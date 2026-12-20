// Pesanan Shopee/Tokopedia/Blibli baru → atur pengiriman otomatis (pickup) → PDF label dikirim ke grup WA online order.
// Kurir instan/same day TIDAK diatur otomatis (grup dikabari, admin atur manual); labelnya tetap dikirim otomatis setelah diatur.
// Jalan tiap menit dari pushTick (pesanan masuk DB lewat autoSyncTick tiap 10 menit).
// Env AUTO_LABEL_GRUP: nama grup WA (dicari di GOWA) atau JID "…@g.us". Default "online order tirtonic". "off" = mati.
// Hanya pesanan yang masuk setelah fitur aktif (MULAI) → pesanan lama tidak ikut diatur.
// Tiap langkah dikunci PushLog (unik): atur kirim dicoba sekali (gagal → kabar ke grup, atur manual); label diulang s.d. 2 hari.
import { prisma } from "@/server/db";
import { activeShop, fresh, DEMO } from "./sync";
import * as lg from "./shopee-logistics";
import * as tt from "./tiktok-ops";
import { call as ttCall } from "./tiktok";
import { gowaFile, gowaText, cariGrup, kirimFotoBarang } from "@/server/wa";
import { catatPesanGrup } from "./nota-online";
import { blibliBuatPaket, blibliLabel } from "./blibli";

const MULAI = new Date("2026-12-07T16:00:00Z"); // 7 Des 2026 23.00 WIB
const PERLU_KIRIM = ["READY_TO_SHIP", "AWAITING_SHIPMENT"];
const SIAP_LABEL = ["PROCESSED", "AWAITING_COLLECTION"];
const NAMA = { SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia", BLIBLI: "Blibli" } as Record<string, string>;
/** Kurir instan / same day (SPX Instant, GoSend/Gojek, Grab, Instant, Same Day): driver langsung dipesan saat atur kirim → admin atur manual saat barang siap. */
export const kurirInstan = (kurir: string | null | undefined) => /instan|same[\s-]?day|gosend|go-send|gojek|grab/i.test(kurir ?? "");

async function kunci(key: string) {
  try {
    await prisma.pushLog.create({ data: { key } });
    return true;
  } catch {
    return false;
  }
}

async function ctxShop(platform: "SHOPEE" | "TOKOPEDIA" | "BLIBLI") {
  const s = await activeShop(platform);
  if (!s || s.shopId === DEMO) return null;
  const f = await fresh(s);
  return { token: f.accessToken, shopId: f.shopId, cipher: f.cipher ?? "" };
}

// --- atur pengiriman ---

async function aturShopee(c: { token: string; shopId: string }, sn: string) {
  const p = await lg.shippingParameter(c, sn);
  if (p.needed.pickup.length || (p.addresses.length && !p.needed.dropoff.length)) {
    const a = p.addresses.find((x) => x.flags.includes("pickup_address")) ?? p.addresses.find((x) => x.flags.includes("default_address")) ?? p.addresses[0];
    if (!a) throw new Error("alamat pickup Shopee tidak ada");
    const slot = a.slots.find((s) => s.recommended) ?? a.slots[0];
    await lg.shipOrder(c, sn, { mode: "pickup", addressId: a.id, timeId: slot?.id });
  } else if (!p.needed.nonIntegrated.length) {
    // info_needed dropoff kosong / tak ada (mis. JNE Reguler) = antar ke counter tanpa isian; Shopee yang menolak kalau tidak boleh.
    await lg.shipOrder(c, sn, { mode: "dropoff", branchId: p.branches[0]?.id });
  } else throw new Error(`kurir tidak terintegrasi, perlu resi manual (${p.needed.nonIntegrated.join(", ")})`);
}

// ponytail: endpoint Ship Package TikTok 202309 (handover_time_slots + ship). Belum diuji dgn pesanan asli.
async function aturTiktok(c: { token: string; cipher: string }, packageId: string) {
  const enc = encodeURIComponent(packageId);
  const s = await ttCall<{ can_pickup?: boolean; can_drop_off?: boolean; pickup_slots?: { start_time: number; end_time: number; avaliable?: boolean }[] }>(
    `/fulfillment/202309/packages/${enc}/handover_time_slots`,
    c,
  );
  if (s.can_pickup !== false) {
    const slot = s.pickup_slots?.find((x) => x.avaliable !== false);
    await ttCall(`/fulfillment/202309/packages/${enc}/ship`, { ...c, method: "POST", body: { handover_method: "PICKUP", ...(slot ? { pickup_slot: { start_time: slot.start_time, end_time: slot.end_time } } : {}) } });
  } else if (s.can_drop_off) await ttCall(`/fulfillment/202309/packages/${enc}/ship`, { ...c, method: "POST", body: { handover_method: "DROP_OFF" } });
  else throw new Error("pickup & drop off tidak tersedia");
}

// --- label ---

type Ord = Awaited<ReturnType<typeof prisma.marketplaceOrder.findFirstOrThrow>>;
const isi = (o: Ord) => ((o.items as { name?: string; qty?: number }[] | null) ?? []).map((i) => `${i.qty ?? 1}x ${i.name ?? "-"}`).join("\n");

async function labelPdf(o: Ord, c: { token: string; shopId: string; cipher: string }): Promise<{ data: ArrayBuffer; resi: string | null }> {
  if (o.platform === "BLIBLI") {
    if (!o.packageId) throw new Error("paket belum ada");
    return { data: await blibliLabel(o.packageId), resi: o.trackingNo };
  }
  if (o.platform === "SHOPEE") {
    const f = await lg.shippingLabel(c, [o.orderSn]);
    return { data: f.data, resi: o.trackingNo || (await lg.trackingNumber(c, o.orderSn).catch(() => "")) || null };
  }
  if (!o.packageId) throw new Error("paket belum ada");
  const d = await tt.shippingDocument(c, o.packageId, "SHIPPING_LABEL");
  const res = await fetch(d.url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`unduh label ${res.status}`);
  return { data: await res.arrayBuffer(), resi: d.trackingNo };
}

let jalan = false;
const cobaLabel = new Map<string, number>(); // id → terakhir coba (label belum siap: ulang tiap 5 menit)
let grupCache: { jid: string; at: number } | null = null;

/** JID grup WA online order (AUTO_LABEL_GRUP, bawaan "online order tirtonic"); null = mati / tak ketemu. */
export async function grup(): Promise<string | null> {
  const v = (process.env.AUTO_LABEL_GRUP ?? "online order tirtonic").trim();
  if (!v || v.toLowerCase() === "off") return null;
  if (v.endsWith("@g.us")) return v;
  if (grupCache && Date.now() - grupCache.at < 60 * 60_000) return grupCache.jid;
  const jid = await cariGrup(v);
  if (jid) grupCache = { jid, at: Date.now() };
  return jid;
}

export async function autoLabelTick() {
  if (jalan) return;
  jalan = true;
  try {
    const to = await grup();
    if (!to) return;
    const since = new Date(Math.max(MULAI.getTime(), Date.now() - 2 * 86_400_000));
    const os = await prisma.marketplaceOrder.findMany({
      where: { platform: { in: ["SHOPEE", "TOKOPEDIA", "BLIBLI"] }, orderedAt: { gte: since }, status: { in: [...PERLU_KIRIM, ...SIAP_LABEL] } },
      orderBy: { orderedAt: "asc" },
      take: 500, // dulu 30: pesanan yang labelnya sudah terkirim tapi belum di-pickup memenuhi kuota → pesanan baru tidak pernah diproses
    });
    if (!os.length) return;
    const done = new Set((await prisma.pushLog.findMany({ where: { key: { in: os.flatMap((o) => [`autoship:${o.id}`, `label:${o.id}`]) } }, select: { key: true } })).map((r) => r.key));
    let n = 0;
    const ctx: Record<string, Awaited<ReturnType<typeof ctxShop>>> = {};
    for (const o of os) {
      if (done.has(`label:${o.id}`) || (PERLU_KIRIM.includes(o.status) && done.has(`autoship:${o.id}`))) continue;
      if (++n > 30) break; // maks 30 pesanan diproses per menit
      const c = (ctx[o.platform] ??= await ctxShop(o.platform as "SHOPEE" | "TOKOPEDIA" | "BLIBLI").catch(() => null));
      if (!c) continue;
      const nama = `${NAMA[o.platform]} ${o.orderSn}`;

      if (PERLU_KIRIM.includes(o.status)) {
        if (o.platform === "TOKOPEDIA" && (o.shippingType === "SELLER" || !o.packageId)) {
          // kirim sendiri / paket belum ada: tidak bisa diatur otomatis → kabari grup sekali (paket belum ada: tunggu 1 jam dulu)
          if ((o.shippingType === "SELLER" || Date.now() - o.orderedAt.getTime() > 3600_000) && (await kunci(`manual:${o.id}`))) {
            const id = await gowaText(to, `📦 Pesanan ${nama}${o.courier ? ` (${o.courier})` : ""} perlu diatur manual (${o.shippingType === "SELLER" ? "kirim sendiri" : "paket belum tersedia dari Tokopedia"}).\n${isi(o)}`);
            await catatPesanGrup(id, o.platform, o.orderSn);
          }
          continue;
        }
        if (done.has(`autoship:${o.id}`) || !(await kunci(`autoship:${o.id}`))) continue;
        if (kurirInstan(o.courier)) {
          const id = await gowaText(to, `⚡ Pesanan instan masuk: *${nama}*${o.courier ? ` (${o.courier})` : ""}\n${isi(o)}\nAtur pengiriman manual di Hub kalau barang sudah siap (driver langsung dipesan). Label dikirim otomatis setelahnya.`);
          await catatPesanGrup(id, o.platform, o.orderSn); // reply nama cabang → nota di POS
          continue;
        }
        try {
          if (o.platform === "SHOPEE") await aturShopee(c, o.orderSn);
          else if (o.platform === "BLIBLI") {
            const ids = ((o.items as { id?: string | null }[] | null) ?? []).flatMap((i) => (i.id ? [i.id] : []));
            if (!ids.length) throw new Error("nomor order item Blibli tidak ada");
            await prisma.marketplaceOrder.update({ where: { id: o.id }, data: { packageId: o.packageId ?? (await blibliBuatPaket(ids)) } });
          } else await aturTiktok(c, o.packageId!);
          await prisma.marketplaceOrder.update({ where: { id: o.id }, data: { status: o.platform === "SHOPEE" || o.platform === "BLIBLI" ? "PROCESSED" : "AWAITING_COLLECTION" } });
        } catch (e) {
          console.error("[auto-label] atur kirim", nama, e);
          await gowaText(to, `Gagal atur pengiriman otomatis ${nama}: ${e instanceof Error ? e.message : e}\nSilakan atur manual.`);
        }
        continue; // label di tick berikutnya (resi butuh waktu)
      }

      if (done.has(`label:${o.id}`)) continue;
      if (Date.now() - (cobaLabel.get(o.id) ?? 0) < 5 * 60_000) continue;
      cobaLabel.set(o.id, Date.now());
      try {
        const { data, resi } = await labelPdf(o, c);
        if (resi && resi !== o.trackingNo) await prisma.marketplaceOrder.update({ where: { id: o.id }, data: { trackingNo: resi } });
        if (!(await kunci(`label:${o.id}`))) continue;
        const caption = [`*${nama}*`, resi ? `Resi: ${resi}` : null, o.courier ? `Kurir: ${o.courier}` : null, isi(o), o.buyerNote ? `Catatan pembeli: ${o.buyerNote}` : null].filter(Boolean).join("\n");
        const id = await gowaFile(to, caption, data, `Label ${o.orderSn}.pdf`);
        if (!id) {
          await prisma.pushLog.delete({ where: { key: `label:${o.id}` } }).catch(() => null); // coba lagi tick berikutnya
        } else {
          await catatPesanGrup(id, o.platform, o.orderSn); // reply nama cabang → nota di POS
          await kirimFotoBarang(to, (o.items as { name?: string; qty?: number; image?: string | null }[] | null) ?? [], o);
        }
      } catch (e) {
        console.error("[auto-label] label", nama, e instanceof Error ? e.message : e); // resi/label belum siap → ulang
        // sudah 3 jam lebih label belum bisa diambil → kabari grup sekali (tetap dicoba ulang)
        if (Date.now() - o.orderedAt.getTime() > 3 * 3600_000 && (await kunci(`labelgagal:${o.id}`)))
          await gowaText(to, `Label ${nama} belum bisa diambil otomatis: ${e instanceof Error ? e.message : e}\nCek / cetak manual di Hub. Bot tetap mencoba lagi.`);
      }
    }
  } finally {
    jalan = false;
  }
}

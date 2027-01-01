// Stok Hub = sumber kebenaran stok per cabang (tabel StokCabang). Kasir & WMS pakai stok cabangnya sendiri;
// Shopee, Tokopedia & tirtonic.com menayangkan TOTAL 3 cabang (dikirim ke listing mana pun yang ada).
// Aktif setelah Boss/Admin menekan "Mulai stok Hub" (AkSetting "stok:hub" = { mulai }); sebelum itu pakai cara lama.
import { prisma } from "@/server/db";
import { bolehUbah } from "@/lib/flags";
import type { Result } from "@/server/pos-stock";

const KUNCI = "stok:hub";
const k = (sku: string) => sku.trim().toLowerCase();
let aktifCache: { at: number; mulai: Date | null } | null = null;

/** Waktu stok Hub mulai dipakai; null = belum aktif. */
export async function hubMulai(): Promise<Date | null> {
  if (aktifCache && Date.now() - aktifCache.at < 30_000) return aktifCache.mulai;
  const s = await prisma.akSetting.findUnique({ where: { key: KUNCI } });
  const mulai = s ? new Date((JSON.parse(s.value) as { mulai: string }).mulai) : null;
  aktifCache = { at: Date.now(), mulai };
  return mulai;
}

/** Stok semua SKU per cabang: sku(lowercase) → branchId → qty. */
export async function stokHub(): Promise<Map<string, Map<string, number>>> {
  const m = new Map<string, Map<string, number>>();
  for (const r of await prisma.stokCabang.findMany()) (m.get(r.sku) ?? m.set(r.sku, new Map()).get(r.sku)!).set(r.branchId, r.qty);
  return m;
}

/** Ubah stok 1 SKU di 1 cabang: delta (qty) atau angka pasti (set). Tidak pernah minus. */
export async function ubahStok(sku: string, branchId: string, ch: { qty: number } | { set: number }) {
  const id = { sku: k(sku), branchId };
  return prisma.$transaction(async (tx) => {
    const lama = (await tx.stokCabang.findUnique({ where: { sku_branchId: id } }))?.qty ?? 0;
    const baru = Math.max(0, "set" in ch ? ch.set : lama + ch.qty);
    await tx.stokCabang.upsert({ where: { sku_branchId: id }, create: { ...id, qty: baru }, update: { qty: baru } });
    return { sebelum: lama, sesudah: baru };
  });
}

/** Total stok SKU (semua cabang) → tiap listing Shopee, Tokopedia & tirtonic.com yang SKU-nya sama.
 *  paksa = abaikan saklar tulis (pemulihan sekali jalan). Listing multi-gudang: total ditaruh di gudang cabang yang stoknya paling banyak, gudang lain 0. */
export async function dorongTotal(sku: string, paksa = false): Promise<Result[]> {
  const { cocokSku } = await import("@/server/pos-catalog");
  const { writeStock } = await import("@/server/pos-stock");
  const { DEMO, pushItem } = await import("@/server/marketplace/sync");
  const { UNLIMITED } = await import("@/server/marketplace/website");
  const rows = await prisma.stokCabang.findMany({ where: { sku: k(sku) } });
  const total = rows.reduce((n, r) => n + r.qty, 0);
  const terbanyak = new Map(rows.map((r) => [r.branchId, r.qty]));
  const branches = await prisma.branch.findMany({ select: { id: true, warehouseIds: true } });
  const cabangGudang = new Map(branches.flatMap((b) => b.warehouseIds.map((w) => [w, b.id] as const)));
  const items = await prisma.marketplaceItem.findMany({ where: { deletedAt: null, shopId: { not: DEMO }, platform: { in: ["SHOPEE", "TOKOPEDIA", "WEBSITE", "BLIBLI"] }, OR: cocokSku(sku) } });
  const out: Result[] = [];
  for (const it of items) {
    if ((!paksa && !bolehUbah(it.platform)) || (it.platform === "WEBSITE" && it.stock === UNLIMITED)) continue;
    const list = ((it.whStock as { id: string; stock: number }[] | null) ?? []).filter((w) => w.id);
    const r: Result = { sku, platform: it.platform, warehouse: "" };
    try {
      if (list.length && it.platform !== "WEBSITE") {
        const skor = (w: { id: string; stock: number }) => terbanyak.get(cabangGudang.get(`${it.platform}:${w.id}`) ?? "") ?? -1;
        const utama = [...list].sort((a, b) => skor(b) - skor(a) || b.stock - a.stock)[0];
        r.warehouse = utama.id;
        for (const w of list) {
          const mau = w.id === utama.id ? total : 0;
          if (w.stock !== mau) await writeStock(it.platform, it.itemId, it.modelId, w.id, mau);
        }
        const whStock = list.map((w) => ({ ...w, stock: w.id === utama.id ? total : 0 }));
        await prisma.marketplaceItem.update({ where: { id: it.id }, data: { whStock, stock: total } });
      } else if (it.stock !== total) await pushItem(it.id, { stock: total }, paksa);
      Object.assign(r, { before: it.stock, after: total });
    } catch (e) {
      r.error = e instanceof Error ? e.message : "gagal";
    }
    out.push(r);
  }
  return out;
}

/** Rekonsiliasi (tiap jam setelah sinkron produk): listing yang stoknya beda dari total Hub dikirim ulang. */
export async function dorongSemua() {
  if (!(await hubMulai())) return { sent: 0 };
  const { DEMO } = await import("@/server/marketplace/sync");
  const { skuDari } = await import("@/server/pos-catalog");
  const [hub, items] = await Promise.all([
    stokHub(),
    prisma.marketplaceItem.findMany({ where: { deletedAt: null, shopId: { not: DEMO }, platform: { in: ["SHOPEE", "TOKOPEDIA", "WEBSITE", "BLIBLI"] } }, select: { platform: true, itemId: true, modelId: true, sku: true, localSku: true, stock: true } }),
  ]);
  const beda = new Set<string>();
  for (const it of items) {
    const s = k(skuDari(it));
    const m = s && hub.get(s);
    if (!m) continue;
    const total = [...m.values()].reduce((n, x) => n + x, 0);
    if (it.stock !== total && !(it.platform === "WEBSITE" && it.stock === 999)) beda.add(s);
  }
  let sent = 0;
  for (const s of beda) if (!(await dorongTotal(s)).some((r) => r.error)) sent++;
  if (beda.size) console.log(`[stok hub] ${sent}/${beda.size} SKU disamakan ke marketplace & web`);
  return { sent };
}

/** Mulai stok Hub: stok cabang = stok gudang marketplace sekarang (setelah tarik ulang), lalu hasil impor Accurate
 *  yang gagal masuk marketplace ditimpakan (angka fisik). Sekali jalan. */
export async function mulaiStokHub(): Promise<{ sku: number; timpa: number }> {
  if (await hubMulai()) throw new Error("Stok Hub sudah aktif.");
  const { syncItems } = await import("@/server/marketplace/sync");
  const { buildCatalog, tokoGudang } = await import("@/server/pos-catalog");
  for (const p of ["SHOPEE", "TOKOPEDIA"] as const) await syncItems(p).catch((e) => console.error("[stok hub] sync", p, e));
  const mulai = new Date();
  const toko = await tokoGudang();
  const { items } = await buildCatalog(null, toko, { pakaiHub: false });
  const data = new Map<string, number>();
  for (const it of items) for (const s of it.stocks) if (s.branchId && toko.some((t) => t.id === s.branchId)) data.set(`${it.key}|${s.branchId}`, s.stock);
  // Impor Accurate yang gagal ke marketplace: angka fisik opname terbaru per SKU+cabang.
  const opn = await prisma.opname.findMany({ where: { status: "DISETUJUI", catatan: "Impor stok Accurate" }, orderBy: { disetujuiAt: "asc" }, select: { no: true, branchId: true, items: { select: { sku: true, fisik: true } } } });
  const gagal = new Set((await prisma.stokGerak.findMany({ where: { refType: "OPNAME", refId: { in: opn.map((o) => o.no) }, gagal: true }, select: { sku: true, refId: true } })).map((g) => `${g.refId}|${k(g.sku)}`));
  let timpa = 0;
  for (const o of opn) for (const i of o.items) if (gagal.has(`${o.no}|${k(i.sku)}`)) { data.set(`${k(i.sku)}|${o.branchId}`, i.fisik); timpa++; }
  const rows = [...data].map(([key, qty]) => ({ sku: key.slice(0, key.lastIndexOf("|")), branchId: key.slice(key.lastIndexOf("|") + 1), qty: Math.max(0, qty) }));
  await prisma.$transaction([prisma.stokCabang.deleteMany(), prisma.stokCabang.createMany({ data: rows, skipDuplicates: true })]);
  await prisma.akSetting.upsert({ where: { key: KUNCI }, create: { key: KUNCI, value: JSON.stringify({ mulai }) }, update: { value: JSON.stringify({ mulai }) } });
  aktifCache = null;
  void dorongSemua().catch((e) => console.error("[stok hub] dorong", e));
  return { sku: new Set(rows.map((r) => r.sku)).size, timpa };
}

// --- Pesanan online (Shopee, Tokopedia, tirtonic.com) ---
const BATAL = ["CANCELLED", "CANCEL", "IN_CANCEL"];
type BarisOrder = { name: string; sku: string | null; qty: number; id?: string | null };

/** SKU baris pesanan web (tanpa SKU): cocokkan listing WEBSITE lewat id produk + nama. */
async function skuWeb(b: BarisOrder): Promise<string | null> {
  const { skuDari } = await import("@/server/pos-catalog");
  const c = await prisma.marketplaceItem.findMany({ where: { platform: "WEBSITE", deletedAt: null, OR: [{ name: b.name }, ...(b.id ? [{ itemId: b.id }] : [])] }, select: { platform: true, itemId: true, modelId: true, sku: true, localSku: true, name: true } });
  const it = c.find((x) => x.name === b.name) ?? (c.length === 1 ? c[0] : null);
  return it ? skuDari(it) || null : null;
}

/** Pesanan masuk/berubah → potong stok cabang (sekali), batal → kembalikan. Cabang = cabang penyiap
 *  bila sudah ditetapkan, selain itu cabang yang stoknya paling banyak. Pesanan sebelum stok Hub aktif dilewati. */
export async function stokPesanan(o: { platform: string; orderSn: string; status: string; orderedAt: Date; items: BarisOrder[]; branchId?: string | null }) {
  const mulai = await hubMulai();
  // Belum bayar / pre-order DP: belum potong stok.
  if (!mulai || o.orderedAt < mulai || /UNPAID|PENDING|WAITING|EXPIRED|ON_HOLD/.test(o.status)) return;
  const { tulisGerak } = await import("@/server/stok-gerak");
  const ref = `${o.platform}:${o.orderSn}`;
  const ada = await prisma.stokGerak.findMany({ where: { refType: { in: ["ORDER", "ORDER_BATAL"] }, refId: ref } });
  const potong = ada.filter((g) => g.refType === "ORDER");
  if (BATAL.includes(o.status)) {
    if (!potong.length || ada.some((g) => g.refType === "ORDER_BATAL")) return;
    for (const g of potong) {
      const s = await ubahStok(g.sku, g.branchId, { qty: -g.qty });
      await tulisGerak({ sku: g.sku, nama: g.nama, branchId: g.branchId, qty: -g.qty, jenis: "BATAL_ONLINE", refType: "ORDER_BATAL", refId: ref, results: await dorongTotal(g.sku), ...s });
    }
    return;
  }
  if (potong.length) return;
  const hub = await stokHub();
  for (const b of o.items) {
    const sku = b.sku?.trim() || (o.platform === "WEBSITE" ? await skuWeb(b) : null);
    if (!sku || b.qty <= 0) continue;
    const per = hub.get(k(sku));
    const cabang = o.branchId ?? (per ? [...per].sort((x, y) => y[1] - x[1])[0]?.[0] : undefined);
    if (!cabang) continue; // SKU belum ada di stok Hub
    const s = await ubahStok(sku, cabang, { qty: -b.qty });
    await tulisGerak({ sku, nama: b.name, branchId: cabang, qty: -b.qty, jenis: "JUAL_ONLINE", refType: "ORDER", refId: ref, results: await dorongTotal(sku), ...s });
  }
}

/** Cabang penyiap pesanan ditetapkan (reply grup WA) → pindahkan potongan stok ke cabang itu. */
export async function pindahCabangPesanan(platform: string, orderSn: string, branchId: string, sku?: string) {
  if (!(await hubMulai())) return;
  const ref = `${platform}:${orderSn}`;
  if (await prisma.stokGerak.count({ where: { refType: "ORDER_BATAL", refId: ref } })) return;
  // produk yang dipisah ke cabang lain (reply foto) tidak ikut pindah bersama pesanan
  const { bacaPisah, samaBarang } = await import("@/server/marketplace/nota-online");
  const items = ((await prisma.marketplaceOrder.findFirst({ where: { platform, orderSn }, select: { items: true } }))?.items as { name?: string; sku?: string | null }[] | null) ?? [];
  const pisah = Object.keys(await bacaPisah(platform, orderSn));
  const lain = sku ? [] : items.filter((i) => i.sku && pisah.some((k) => samaBarang(k, i.name ?? ""))).map((i) => i.sku!.toLowerCase());
  for (const g of await prisma.stokGerak.findMany({ where: { refType: "ORDER", refId: ref, branchId: { not: branchId }, ...(sku ? { sku: { equals: sku, mode: "insensitive" as const } } : {}) } })) {
    if (lain.includes(g.sku.toLowerCase())) continue;
    await ubahStok(g.sku, g.branchId, { qty: -g.qty }); // kembalikan ke cabang lama (qty gerak negatif)
    const s = await ubahStok(g.sku, branchId, { qty: g.qty });
    await prisma.stokGerak.update({ where: { id: g.id }, data: { branchId, sebelum: s.sebelum, sesudah: s.sesudah, catatan: `pindah cabang penyiap` } });
  }
}

/** 1 produk pesanan disiapkan cabang lain (reply foto di grup) → stok produk itu pindah cabang. */
export const pindahCabangBarang = (platform: string, orderSn: string, sku: string, branchId: string) => pindahCabangPesanan(platform, orderSn, branchId, sku);

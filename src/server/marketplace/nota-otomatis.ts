// Pesanan Shopee/Tokopedia/tirtonic.com yang dibayar → nota online otomatis (menunggu ACC Order Specialist di
// /penjualan-online), baru masuk Rekap Finance setelah disetujui. Staf tidak perlu input manual.
// Sekali per pesanan (PushLog "mpnota:PLAT:sn") → nota yang ditolak OS tidak dibuat ulang.
// Nota manual staf untuk pesanan yang sama (no. pesanan, atau tanggal WIB + total sama) → tidak dibuat (tidak dobel).
// Mulai 19 Des 2026 (CETAK): nota online baru dibuat saat kasir cetak nota di POS (notaSaatCetak), langsung final.
import { prisma } from "@/server/db";
import type { MarketplaceOrder } from "@/generated/prisma";

const MULAI = new Date("2026-12-15T17:00:00Z"); // 16 Des 2026 00.00 WIB
export const BATAL = ["UNPAID", "CANCELLED", "IN_CANCEL", "PENDING", "WAITING_PAYMENT", "EXPIRED", "FAILED"];
export const NAMA_MP: Record<string, string> = { SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia", WEBSITE: "Website", BLIBLI: "Blibli" };
/** Pesanan sejak ini masuk rekap saat nota dicetak di POS (bukan saat pesanan masuk). 19 Des 2026 00.00 WIB. */
export const CETAK = new Date("2026-12-18T17:00:00Z");
const tglWib = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
/** Pesanan online dipesan ≥ 21.00 WIB → masuk rekap 00.00 WIB hari berikutnya (toko tutup 21.00). null = jam normal. */
export function malamBerikut(orderedAt: Date): Date | null {
  const w = new Date(orderedAt.getTime() + 7 * 3600_000);
  if (w.getUTCHours() < 21) return null;
  return new Date(Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate() + 1) - 7 * 3600_000);
}

let jalan = false;
export async function notaOtomatis() {
  if (jalan) return;
  jalan = true;
  try {
    const os = await prisma.marketplaceOrder.findMany({
      where: { platform: { in: Object.keys(NAMA_MP) }, orderedAt: { gte: MULAI }, status: { notIn: BATAL } },
      orderBy: { orderedAt: "asc" },
      take: 2000,
    });
    if (!os.length) return;
    const done = new Set((await prisma.pushLog.findMany({ where: { key: { in: os.map((o) => `mpnota:${o.platform}:${o.orderSn}`) } }, select: { key: true } })).map((r) => r.key));
    const baru = os.filter((o) => !done.has(`mpnota:${o.platform}:${o.orderSn}`));
    if (!baru.length) return;
    const manual = await prisma.salesReport.findMany({ where: { channel: "online", soldAt: { gte: new Date(MULAI.getTime() - 86_400_000) } }, select: { notaNo: true, soldAt: true, grandTotal: true } });
    const sn = new Set(manual.map((m) => m.notaNo).filter(Boolean));
    const tglTotal = new Set(manual.map((m) => `${tglWib(m.soldAt)}|${m.grandTotal}`));
    // pembuat nota = akun Boss pertama (kolom wajib); tampil "Sales: Shopee/Tokopedia/Website"
    const boss = await prisma.user.findFirst({ where: { isActive: true, roles: { some: { role: { code: "BOSS" } } } }, orderBy: { createdAt: "asc" }, select: { id: true } });
    if (!boss) return;
    let n = 0;
    for (const o of baru) {
      const lama = o.orderedAt < CETAK;
      const malam = malamBerikut(o.orderedAt); // ≥21.00 WIB → 00.00 besok
      // Pesanan ≥ 19 Des yang dipesan < 21.00 WIB masuk saat kasir cetak, bukan otomatis.
      if (!lama && !malam) continue;
      if (sn.has(o.orderSn) || tglTotal.has(`${tglWib(o.orderedAt)}|${o.total}`)) continue; // sudah diinput staf
      try {
        await prisma.pushLog.create({ data: { key: `mpnota:${o.platform}:${o.orderSn}` } });
      } catch {
        continue;
      }
      if (lama) {
        // Pesanan lama: nota menunggu ACC Order Specialist (soldAt = waktu pesan).
        await prisma.salesReport.create({ data: { ...(await dataNota(o)), createdById: boss.id } });
      } else {
        // Pesanan malam (≥21.00): langsung final, tanggal 00.00 besok.
        await prisma.salesReport.create({ data: { ...(await dataNota(o)), soldAt: malam!, createdById: boss.id, approvedAt: malam!, approvedById: boss.id } });
      }
      n++;
    }
    if (n) {
      const { notifyRole } = await import("@/server/notify");
      await notifyRole("ORDER_SPECIALIST", { type: "sales_pending", title: `${n} penjualan online baru perlu ACC`, link: "/penjualan-online" }).catch(() => null);
    }
  } finally {
    jalan = false;
  }
}

/** Kode ref sales (panggilan / kata pertama nama, huruf besar) → akun SALES aktif. */
export async function salesDariRef(ref: string | null | undefined): Promise<{ id: string; nama: string } | null> {
  const r = ref?.trim().toUpperCase();
  if (!r) return null;
  const us = await prisma.user.findMany({ where: { isActive: true, roles: { some: { role: { code: "SALES" } } } }, select: { id: true, fullName: true, nickname: true } });
  const u = us.find((x) => (x.nickname?.trim() || x.fullName.trim().split(/\s+/)[0]).toUpperCase() === r);
  return u ? { id: u.id, nama: u.nickname?.trim() || u.fullName.trim().split(/\s+/)[0] } : null;
}

async function dataNota(o: MarketplaceOrder) {
  const sales = await salesDariRef(o.salesRef); // tirtonic.com: kode ref sales → nota atas nama sales itu
  const items = ((Array.isArray(o.items) ? o.items : []) as { name?: string; qty?: number; price?: number }[]).map((i) => {
    const qty = Math.max(1, Math.round(i.qty ?? 1));
    return { name: (i.name || "-").slice(0, 200), qty, price: Math.round(i.price ?? 0), total: Math.round(i.price ?? 0) * qty, note: null };
  });
  return {
    notaNo: o.orderSn,
    soldAt: o.orderedAt,
    customer: (o.recipient || o.buyer || "").slice(0, 120) || null,
    salesman: sales?.nama ?? NAMA_MP[o.platform],
    salesUserId: sales?.id ?? null,
    items,
    subtotal: items.reduce((s, i) => s + i.total, 0),
    total: o.total,
    grandTotal: o.total,
    payments: [{ method: o.payment ? `${NAMA_MP[o.platform]} · ${o.payment}`.slice(0, 60) : NAMA_MP[o.platform], amount: o.total }],
    channel: "online",
    branchName: NAMA_MP[o.platform],
    photoKey: "",
  };
}

/** Kasir cetak nota online pertama kali → penjualan online masuk rekap (tanggal = saat cetak), tanpa ACC. Sekali per pesanan. */
export async function notaSaatCetak(id: string, userId: string | null) {
  const o = await prisma.marketplaceOrder.findUnique({ where: { id } });
  if (!o || o.orderedAt < CETAK || !NAMA_MP[o.platform] || BATAL.includes(o.status)) return;
  try {
    await prisma.pushLog.create({ data: { key: `mpnota:${o.platform}:${o.orderSn}` } });
  } catch {
    return; // sudah dibuat
  }
  if (await prisma.salesReport.count({ where: { channel: "online", notaNo: o.orderSn } })) return; // sudah diinput staf
  const by = userId ?? (await prisma.user.findFirst({ where: { isActive: true, roles: { some: { role: { code: "BOSS" } } } }, orderBy: { createdAt: "asc" }, select: { id: true } }))?.id;
  if (!by) return;
  const soldAt = malamBerikut(o.orderedAt) ?? new Date(); // ≥21.00 WIB → masuk 00.00 besok
  await prisma.salesReport.create({ data: { ...(await dataNota(o)), soldAt, createdById: by, approvedAt: soldAt, approvedById: by } });
}

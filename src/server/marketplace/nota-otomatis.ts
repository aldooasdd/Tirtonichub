// Pesanan Shopee/Tokopedia/tirtonic.com yang dibayar → nota online otomatis (menunggu ACC Order Specialist di
// /penjualan-online), baru masuk Rekap Finance setelah disetujui. Staf tidak perlu input manual.
// Sekali per pesanan (PushLog "mpnota:PLAT:sn") → nota yang ditolak OS tidak dibuat ulang.
// Nota manual staf untuk pesanan yang sama (no. pesanan, atau tanggal WIB + total sama) → tidak dibuat (tidak dobel).
import { prisma } from "@/server/db";

const MULAI = new Date("2026-12-15T17:00:00Z"); // 16 Des 2026 00.00 WIB
export const BATAL = ["UNPAID", "CANCELLED", "IN_CANCEL", "PENDING", "WAITING_PAYMENT", "EXPIRED", "FAILED"];
export const NAMA_MP: Record<string, string> = { SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia", WEBSITE: "Website", BLIBLI: "Blibli" };
const tglWib = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);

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
      try {
        await prisma.pushLog.create({ data: { key: `mpnota:${o.platform}:${o.orderSn}` } });
      } catch {
        continue;
      }
      if (sn.has(o.orderSn) || tglTotal.has(`${tglWib(o.orderedAt)}|${o.total}`)) continue; // sudah diinput staf
      const items = ((Array.isArray(o.items) ? o.items : []) as { name?: string; qty?: number; price?: number }[]).map((i) => {
        const qty = Math.max(1, Math.round(i.qty ?? 1));
        return { name: (i.name || "-").slice(0, 200), qty, price: Math.round(i.price ?? 0), total: Math.round(i.price ?? 0) * qty, note: null };
      });
      const sub = items.reduce((s, i) => s + i.total, 0);
      await prisma.salesReport.create({
        data: {
          notaNo: o.orderSn,
          soldAt: o.orderedAt,
          customer: (o.recipient || o.buyer || "").slice(0, 120) || null,
          salesman: NAMA_MP[o.platform],
          items,
          subtotal: sub,
          total: o.total,
          grandTotal: o.total,
          payments: [{ method: o.payment ? `${NAMA_MP[o.platform]} · ${o.payment}`.slice(0, 60) : NAMA_MP[o.platform], amount: o.total }],
          channel: "online",
          branchName: NAMA_MP[o.platform],
          photoKey: "",
          createdById: boss.id,
        },
      });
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

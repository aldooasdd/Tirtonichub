import { prisma } from "@/server/db";
import { requireAuth, assert } from "@/server/auth/rbac";
import { can } from "@/server/auth/permissions";
import { DEMO, activeShop, fresh } from "@/server/marketplace/sync";
import { returnList } from "@/server/marketplace/shopee-returns";
import { RETURN_STATUS } from "@/lib/return-status";
import { JENIS, STATUS, linkForm, pesanLink, type Jenis } from "@/server/after-sales";
import { AfterSales, type AsRow, type RiwayatRow } from "@/components/after-sales/after-sales";

export const dynamic = "force-dynamic";
const detikKini = () => Math.floor(Date.now() / 1000);

/** After sales: pengajuan retur/cancel/cashback pesanan website & lainnya + riwayat semua marketplace. OS & Stock Room. */
export default async function AfterSalesPage() {
  const ctx = await requireAuth();
  const os = ctx.allRoles.some(can.manageOnlineSales);
  const stok = ctx.allRoles.some(can.manageStock);
  assert(os || stok);

  const [rows, cabang, batal] = await Promise.all([
    prisma.afterSales.findMany({ orderBy: { createdAt: "desc" }, take: 300 }),
    prisma.branch.findMany({ select: { id: true, name: true } }),
    prisma.marketplaceOrder.findMany({
      where: { status: "CANCELLED", orderedAt: { gte: new Date((detikKini() - 30 * 86400) * 1000) } },
      orderBy: { orderedAt: "desc" },
      take: 300,
      select: { platform: true, orderSn: true, buyer: true, recipient: true, total: true, orderedAt: true },
    }),
  ]);
  const nama = (id: string | null) => cabang.find((b) => b.id === id)?.name.replace(/^Tirtonic\s+/i, "") ?? "Semua cabang";

  const riwayat: RiwayatRow[] = [
    ...rows.filter((r) => r.status !== "LINK" && r.status !== "BATAL").map((r) => ({ platform: r.platform ?? "-", sn: r.notaNo, jenis: JENIS[r.jenis as Jenis] ?? r.jenis, status: STATUS[r.status] ?? r.status, nama: r.nama ?? "", nilai: r.nilai ?? r.total, at: (r.diajukanAt ?? r.createdAt).toISOString() })),
    ...batal.map((o) => ({ platform: o.platform, sn: o.orderSn, jenis: "Cancel", status: "Dibatalkan", nama: o.recipient ?? o.buyer ?? "", nilai: o.total, at: o.orderedAt.toISOString() })),
  ];
  // Retur Shopee 14 hari terakhir (langsung dari API; gagal → lewati).
  const shop = await activeShop("SHOPEE").catch(() => null);
  if (shop && shop.shopId !== DEMO) {
    try {
      const s = await fresh(shop);
      const now = detikKini();
      for (const r of await returnList({ token: s.accessToken, shopId: s.shopId }, now - 14 * 86400, now))
        riwayat.push({ platform: "SHOPEE", sn: r.orderSn, jenis: r.refund && !r.needsLogistics ? "Refund" : "Retur", status: RETURN_STATUS[r.status]?.label ?? r.status, nama: r.buyer, nilai: r.refund, at: new Date(r.created * 1000).toISOString() });
    } catch (e) {
      console.error("[after-sales] retur shopee", e);
    }
  }
  riwayat.sort((a, b) => b.at.localeCompare(a.at));

  const list: AsRow[] = rows.map((r) => ({
    id: r.id, jenis: r.jenis, status: r.status, notaNo: r.notaNo, platform: r.platform ?? "", cabang: nama(r.branchId), nama: r.nama ?? "", phone: r.phone ?? "",
    total: r.total, alasan: r.alasan ?? "", rekening: r.rekening ?? "", fotoKeys: r.fotoKeys, notaKey: r.notaKey ?? "", videoKey: r.videoKey ?? "", catatan: r.catatan ?? "", nilai: r.nilai,
    link: linkForm(r.tok), pesan: pesanLink(r), at: r.createdAt.toISOString(),
  }));

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-24 font-semibold">After Sales</h1>
        <p className="text-14 text-muted-foreground">Retur, cancel, dan cashback pesanan website & lainnya (Shopee/Tokopedia diurus di aplikasinya). Riwayat memuat semua marketplace.</p>
      </div>
      <AfterSales rows={list} riwayat={riwayat} os={os} stok={stok} />
    </div>
  );
}

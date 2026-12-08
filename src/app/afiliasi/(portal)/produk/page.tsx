import { prisma } from "@/server/db";
import { katalogAfiliasi, requireAfiliator } from "@/server/afiliasi";
import { Katalog } from "@/components/afiliasi/katalog";
import { OverviewAfiliasi } from "@/components/afiliasi/overview";
import { ringkasAfiliasi } from "@/lib/afiliasi";

/** Dashboard affiliator: Sales Overview + Payout, di bawahnya langsung produk. */
export default async function AfiliasiProdukPage() {
  const a = await requireAfiliator();
  const [produk, rows] = await Promise.all([
    katalogAfiliasi(),
    prisma.afiliasiPesanan.findMany({ where: { afiliatorId: a.id }, select: { createdAt: true, status: true, untung: true, subtotal: true, dibayarAt: true, withdrawId: true, items: true } }),
  ]);
  return (
    <div className="space-y-6">
      <OverviewAfiliasi {...ringkasAfiliasi(rows)} />
      <div>
        <h1 className="text-20 font-semibold">Produk</h1>
        <p className="text-14 text-muted-foreground">Unduh foto ril untuk promosi, atur harga jual (minimal harga kamu), lalu buat link pembayaran untuk pelanggan.</p>
      </div>
      <Katalog produk={produk} />
    </div>
  );
}

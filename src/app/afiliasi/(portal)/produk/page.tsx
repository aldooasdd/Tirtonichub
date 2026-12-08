import { katalogAfiliasi } from "@/server/afiliasi";
import { Katalog } from "@/components/afiliasi/katalog";

export default async function AfiliasiProdukPage() {
  const produk = await katalogAfiliasi();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-20 font-semibold">Produk</h1>
        <p className="text-14 text-muted-foreground">Unduh foto ril untuk promosi, atur harga jual (minimal harga kamu), lalu buat link pembayaran untuk pelanggan.</p>
      </div>
      <Katalog produk={produk} />
    </div>
  );
}

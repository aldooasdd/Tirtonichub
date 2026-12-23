import Link from "next/link";
import { requireMenu } from "@/server/auth/akses";
import { buildCatalog } from "@/server/pos-catalog";

/** Produk tanpa harga: barang ber-SKU yang muncul di kasir /pos tapi harganya Rp 0
 *  (belum pakai harga dari Accurate). Kasir tak bisa jual sampai harga diisi di Produk Master. */
export default async function ProdukTanpaHargaPage() {
  await requireMenu("produk", "view");
  const { items } = await buildCatalog(null);
  const tanpa = items.filter((i) => i.price <= 0).sort((a, b) => a.name.localeCompare(b.name, "id"));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-24 font-semibold">Produk tanpa harga</h1>
        <p className="text-14 text-muted-foreground">
          {tanpa.length} barang ber-SKU muncul di kasir <code>/pos</code> tapi harganya masih Rp 0. Klik untuk isi harga di Produk Master.
        </p>
      </div>

      {tanpa.length === 0 ? (
        <p className="rounded-lg border bg-card py-10 text-center text-muted-foreground">Semua produk POS sudah punya harga.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-14">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="p-3">Produk</th>
                <th className="p-3">SKU</th>
                <th className="p-3 text-right">Stok</th>
              </tr>
            </thead>
            <tbody className="[&>tr]:border-b [&>tr:last-child]:border-b-0">
              {tanpa.map((i) => (
                <tr key={i.key} className="align-top hover:bg-muted/40">
                  <td className="p-3">
                    <Link href={`/channel/produk?q=${encodeURIComponent(i.sku)}`} className="flex items-center gap-3">
                      {i.img ? (
                        // eslint-disable-next-line @next/next/no-img-element -- foto dari CDN marketplace
                        <img src={i.img} alt="" className="size-12 shrink-0 rounded-md border object-cover" />
                      ) : (
                        <span className="size-12 shrink-0 rounded-md bg-muted" aria-hidden />
                      )}
                      <span className="line-clamp-2 font-medium hover:underline">{i.name}</span>
                    </Link>
                  </td>
                  <td className="p-3 font-mono text-12">{i.sku}</td>
                  <td className="p-3 text-right tabular-nums">{i.stock}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

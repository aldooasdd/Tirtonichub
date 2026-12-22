import Link from "next/link";
import { requireMenu } from "@/server/auth/akses";
import { buildCatalog } from "@/server/pos-catalog";
import { hargaToko } from "@/server/pos-harga";
import { fmtWIB } from "@/lib/datetime";
import { ProdukPos } from "@/components/pos/produk-pos";

/** Produk POS: harga yang dipakai kasir + sumbernya (Accurate / web / marketplace). Upload ekspor Accurate di sini. */
export default async function ProdukPosPage() {
  await requireMenu("pos", "view");
  const [cat, toko] = await Promise.all([buildCatalog(null), hargaToko()]);
  const rows = cat.items.map((p) => ({ sku: p.sku, name: p.variant && !p.name.includes(p.variant) ? `${p.name} - ${p.variant}` : p.name, price: p.price, sumber: p.sumber ?? "SHOPEE", img: p.img }));
  return (
    <div className="space-y-4">
      <div>
        <Link href="/channel/pos" className="text-14 text-muted-foreground">← Tirtonic POS</Link>
        <h1 className="text-24 font-semibold">Produk POS</h1>
        <p className="text-14 text-muted-foreground">
          Harga kasir HANYA dari Accurate. Barang yang belum ada harganya tak bisa dijual di kasir — isi manual di kolom harga, atau upload ekspor Accurate.{" "}
          {toko ? `Harga Accurate terakhir diupload ${fmtWIB(new Date(toko.per))} · ${toko.n} SKU.` : "Harga Accurate belum diupload."}
        </p>
      </div>
      <ProdukPos rows={rows} />
    </div>
  );
}

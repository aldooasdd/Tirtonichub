import Link from "next/link";
import { Prisma } from "@/generated/prisma";
import { prisma } from "@/server/db";
import { aksesSaya, requireMenu } from "@/server/auth/akses";
import { cukup } from "@/lib/akses";
import { fmtWIB } from "@/lib/datetime";
import { skuAcc } from "@/lib/produk-accurate";
import { IsiModal } from "@/components/channel/produk-accurate";

const rupiah = (n: number) => "Rp " + new Intl.NumberFormat("id-ID").format(n);

/** Modal Produk: barang baru yang stoknya tertahan karena harga modal belum ada → Finance isi modal → stok masuk Accurate. */
export default async function ModalProdukPage() {
  await requireMenu("modal-produk", "view");
  const kelola = cukup((await aksesSaya())["modal-produk"], "manage");
  const rows = await prisma.produkAccurate.findMany({ where: { aktif: true, stokTunda: { not: Prisma.DbNull } }, orderBy: { tundaAt: "asc" } });
  return (
    <div className="space-y-4">
      <div>
        <Link href="/channel/produk/accurate" className="text-14 text-muted-foreground">← Produk Accurate</Link>
        <h1 className="text-24 font-semibold">Modal Produk</h1>
        <p className="text-14 text-muted-foreground">Barang yang stoknya sudah diisi WMS tapi belum punya harga modal. Setelah modal diisi, stoknya langsung masuk Accurate.</p>
      </div>
      {!rows.length ? (
        <p className="rounded-lg border p-6 text-center text-14 text-muted-foreground">Tidak ada barang yang menunggu harga modal.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-14">
            <thead className="border-b text-left text-12 text-muted-foreground">
              <tr><th className="p-3">Barang</th><th className="p-3">Harga jual</th><th className="p-3">Stok menunggu</th><th className="p-3">Sejak</th>{kelola && <th className="p-3">Harga modal</th>}</tr>
            </thead>
            <tbody className="[&>tr]:border-b [&>tr:last-child]:border-b-0">
              {rows.map((p) => (
                <tr key={p.id} className="align-top">
                  <td className="p-3"><span className="font-medium">{p.name}</span><span className="block font-mono text-12 text-muted-foreground">{skuAcc(p)}</span></td>
                  <td className="p-3 tabular-nums">{p.harga ? rupiah(p.harga) : "–"}</td>
                  <td className="p-3">{Object.entries(p.stokTunda as Record<string, number>).filter(([, n]) => n).map(([g, n]) => `${g.replace("Gudang ", "")} ${n}`).join(" · ") || "0"}</td>
                  <td className="p-3 text-12 text-muted-foreground">{p.tundaAt ? fmtWIB(p.tundaAt) : "–"}</td>
                  {kelola && <td className="p-3"><IsiModal id={p.id} /></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

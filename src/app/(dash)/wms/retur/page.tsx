import Link from "next/link";
import { requireWms } from "@/server/auth/rbac";
import { DokPage } from "@/server/wms-dok-page";

export default async function ReturPage({ searchParams }: { searchParams: Promise<{ j?: string }> }) {
  await requireWms();
  const beli = (await searchParams).j === "beli";
  const tab = (
    <div className="flex gap-1 text-14">
      <Link href="/wms/retur" className={`rounded-md border px-3 py-1.5 ${!beli ? "bg-muted font-medium" : ""}`}>Dari pembeli</Link>
      <Link href="/wms/retur?j=beli" className={`rounded-md border px-3 py-1.5 ${beli ? "bg-muted font-medium" : ""}`}>Ke supplier</Link>
    </div>
  );
  return beli ? (
    <DokPage jenis={["RETUR_BELI"]} judul="Retur ke Supplier" ket="Barang dikembalikan ke supplier: stok cabang berkurang." tab={tab} />
  ) : (
    <DokPage jenis={["RETUR_JUAL"]} judul="Retur dari Pembeli" ket="Barang kembali dari pembeli: yang kondisinya baik menambah stok cabang, yang rusak hanya dicatat." tab={tab} />
  );
}

import { requireOnlineSales } from "@/server/auth/rbac";
import { TukarBarang } from "@/components/penjualan-online/tukar-barang";

export const dynamic = "force-dynamic";

/** Tukar barang pesanan online (Order Specialist). */
export default async function TukarBarangPage({ searchParams }: { searchParams: Promise<{ no?: string }> }) {
  await requireOnlineSales();
  const { no } = await searchParams;
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-24 font-semibold">Tukar Barang</h1>
        <p className="text-14 text-muted-foreground">Pesanan online yang barangnya ditukar. Pengganti tidak boleh lebih mahal dari barang di nota. Setelah disimpan, cetak ulang nota di POS cabang penyiap (tombol Nota online).</p>
      </div>
      <TukarBarang awal={typeof no === "string" ? no : ""} />
    </div>
  );
}

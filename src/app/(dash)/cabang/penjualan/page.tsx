import { requireHeadBranch } from "@/server/auth/rbac";
import { PenjualanTable } from "@/components/sales/penjualan-table";
import { rekapNotas } from "@/server/rekap-penjualan";

// Kepala Cabang: sama seperti Rekap Penjualan Finance, tapi hanya lihat (tak bisa edit/hapus) + lihat tanda dicek Finance.
export default async function CabangPenjualanPage({ searchParams }: { searchParams: Promise<{ tgl?: string }> }) {
  await requireHeadBranch();
  const { tgl, notas } = await rekapNotas((await searchParams).tgl);
  return <PenjualanTable key={tgl} notas={notas} tgl={tgl} readOnly basePath="/cabang/penjualan" />;
}

import { requireHeadBranch } from "@/server/auth/rbac";
import { PenjualanTable } from "@/components/sales/penjualan-table";
import { rekapNotas } from "@/server/rekap-penjualan";

// Kepala Cabang: sama seperti Rekap Penjualan Finance, tapi hanya lihat (tak bisa edit/hapus) + lihat tanda dicek Finance.
export default async function CabangPenjualanPage({ searchParams }: { searchParams: Promise<{ tgl?: string; nota?: string }> }) {
  await requireHeadBranch();
  const sp = await searchParams;
  const { tgl, nota, notas } = await rekapNotas(sp.tgl, sp.nota);
  return <PenjualanTable key={tgl + nota} notas={notas} tgl={tgl} nota={nota} readOnly basePath="/cabang/penjualan" />;
}

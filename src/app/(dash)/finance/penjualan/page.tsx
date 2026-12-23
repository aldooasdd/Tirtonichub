import { requireFinance } from "@/server/auth/rbac";
import { PenjualanTable } from "@/components/sales/penjualan-table";
import { rekapNotas } from "@/server/rekap-penjualan";

export default async function FinancePenjualanPage({ searchParams }: { searchParams: Promise<{ tgl?: string }> }) {
  await requireFinance();
  const { tgl, notas } = await rekapNotas((await searchParams).tgl);
  // key={tgl}: remount saat ganti tanggal → state centang (dicek) resync dari notas, tak stale
  return <PenjualanTable key={tgl} notas={notas} tgl={tgl} />;
}

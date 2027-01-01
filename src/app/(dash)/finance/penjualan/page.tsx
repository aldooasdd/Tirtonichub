import { requireFinance } from "@/server/auth/rbac";
import { PenjualanTable } from "@/components/sales/penjualan-table";
import { rekapNotas } from "@/server/rekap-penjualan";

export default async function FinancePenjualanPage({ searchParams }: { searchParams: Promise<{ tgl?: string; nota?: string }> }) {
  await requireFinance();
  const sp = await searchParams;
  const { tgl, nota, notas } = await rekapNotas(sp.tgl, sp.nota);
  // key={tgl}: remount saat ganti tanggal → state centang (dicek) resync dari notas, tak stale
  return <PenjualanTable key={tgl + nota} notas={notas} tgl={tgl} nota={nota} />;
}

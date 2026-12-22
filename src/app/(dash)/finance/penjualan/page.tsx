import { requireFinance } from "@/server/auth/rbac";
import { PenjualanTable } from "@/components/sales/penjualan-table";
import { rekapNotas } from "@/server/rekap-penjualan";

export default async function FinancePenjualanPage({ searchParams }: { searchParams: Promise<{ tgl?: string }> }) {
  await requireFinance();
  const { tgl, notas } = await rekapNotas((await searchParams).tgl);
  return <PenjualanTable notas={notas} tgl={tgl} />;
}

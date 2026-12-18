import { requirePayroll } from "@/server/auth/rbac";
import { goals } from "@/server/sales-goals";
import { TargetForm } from "@/components/payroll/payroll-client";

export const dynamic = "force-dynamic";

export default async function TargetSalesPage({ searchParams }: { searchParams: Promise<{ bulan?: string }> }) {
  await requirePayroll();
  const g = await goals((await searchParams).bulan);
  return (
    <TargetForm
      key={g.periode.bulan}
      bulan={g.periode.bulan}
      awal={g.target}
      staf={g.rows.map((r) => ({ id: r.id, nama: r.nama, cabang: r.cabang, capaian: r.capaian })).sort((a, b) => a.cabang.localeCompare(b.cabang) || a.nama.localeCompare(b.nama))}
    />
  );
}

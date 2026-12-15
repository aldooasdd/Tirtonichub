import { requirePayroll } from "@/server/auth/rbac";
import { aturanPayroll } from "@/server/actions/payroll";
import { AturanForm } from "@/components/payroll/payroll-client";

export const dynamic = "force-dynamic";

export default async function AturanGajiPage() {
  await requirePayroll();
  return <AturanForm awal={await aturanPayroll()} />;
}

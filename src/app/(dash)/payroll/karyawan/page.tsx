import { requirePayroll } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { ProfilList } from "@/components/payroll/payroll-client";
import type { Tunjangan } from "@/lib/payroll";

export const dynamic = "force-dynamic";

export default async function GajiKaryawanPage() {
  await requirePayroll();
  const users = await prisma.user.findMany({
    where: { isActive: true, roles: { some: { role: { code: { not: "BOSS" } } } } },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, branch: { select: { name: true } }, gajiProfil: true },
  });
  return (
    <ProfilList
      rows={users.map((u) => ({
        userId: u.id,
        nama: u.fullName,
        cabang: u.branch?.name ?? "—",
        p: {
          gajiPokok: u.gajiProfil?.gajiPokok ?? 0,
          tunjangan: (u.gajiProfil?.tunjangan as Tunjangan[] | undefined) ?? [],
          ptkp: u.gajiProfil?.ptkp ?? "TK/0",
          bpjsKes: u.gajiProfil?.bpjsKes ?? true,
          bpjsTk: u.gajiProfil?.bpjsTk ?? true,
          npwp: u.gajiProfil?.npwp ?? "",
          bank: u.gajiProfil?.bank ?? "",
          noRek: u.gajiProfil?.noRek ?? "",
          atasNama: u.gajiProfil?.atasNama ?? "",
        },
      }))}
    />
  );
}

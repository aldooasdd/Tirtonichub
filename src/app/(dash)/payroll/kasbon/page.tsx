import { requirePayroll } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { KasbonClient } from "@/components/payroll/payroll-client";

export const dynamic = "force-dynamic";

export default async function KasbonPage() {
  await requirePayroll();
  const [kasbon, users] = await Promise.all([
    prisma.kasbon.findMany({ orderBy: [{ sisa: "desc" }, { tanggal: "desc" }], take: 300, include: { user: { select: { fullName: true } } } }),
    prisma.user.findMany({ where: { isActive: true, gajiProfil: { isNot: null } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true } }),
  ]);
  return (
    <KasbonClient
      users={users.map((u) => ({ id: u.id, nama: u.fullName }))}
      rows={kasbon.map((k) => ({ id: k.id, nama: k.user.fullName, tanggal: k.tanggal.toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" }), jumlah: k.jumlah, cicilan: k.cicilan, sisa: k.sisa, ket: k.ket ?? "", oleh: k.oleh ?? "" }))}
    />
  );
}

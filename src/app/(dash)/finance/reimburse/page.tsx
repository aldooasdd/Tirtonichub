import { requireFinance } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { rekeningBayar } from "@/server/akuntansi";
import { ReimburseList } from "@/components/finance/reimburse-list";

export const dynamic = "force-dynamic";

/** Finance: reimbursement dari staf (Sales → Dashboard) → bayar dari rekening (jurnal Kas & Bank) atau tolak. */
export default async function ReimbursePage() {
  await requireFinance();
  const [rows, rekening] = await Promise.all([
    prisma.klaim.findMany({ where: { jenis: { in: ["REIMBURSE", "KASBON"] } }, include: { user: { select: { fullName: true, branch: { select: { name: true } } } } }, orderBy: [{ status: "desc" }, { createdAt: "desc" }], take: 100 }),
    rekeningBayar(),
  ]);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-24 font-semibold">Reimbursement & Kasbon</h1>
        <p className="mt-1 text-14 text-muted-foreground">Nota dari staf: Bayar = catat pengeluaran dari rekening. Kasbon: Setujui = otomatis dipotong dari gaji</p>
      </div>
      <ReimburseList
        rekening={rekening}
        rows={rows.map((k) => ({ id: k.id, jenis: k.jenis, bulan: k.jenis === "KASBON" ? k.jam : null, nama: k.user.fullName, cabang: k.user.branch?.name ?? "—", tanggal: k.tanggal.toISOString().slice(0, 10), jumlah: k.jumlah ?? 0, ket: k.ket, fotoKey: k.fotoKey, status: k.status, catatan: k.catatan }))}
      />
    </div>
  );
}

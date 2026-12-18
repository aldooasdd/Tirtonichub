import Link from "next/link";
import { requirePayroll } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { PeriodeBaru } from "@/components/payroll/payroll-client";
import { rupiah, STATUS_LABEL } from "@/lib/payroll";

export const dynamic = "force-dynamic";

const bulanNama = (b: string) => new Date(`${b}-01T00:00:00Z`).toLocaleDateString("id-ID", { timeZone: "UTC", month: "long", year: "numeric" });

export default async function PayrollPage() {
  await requirePayroll();
  const [periode, jumlahProfil] = await Promise.all([
    prisma.gajiPeriode.findMany({ orderBy: [{ bulan: "desc" }, { jenis: "asc" }], take: 36, include: { slip: { select: { neto: true } } } }),
    prisma.gajiProfil.count({ where: { gajiPokok: { gt: 0 }, user: { isActive: true } } }),
  ]);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-24 font-semibold">Gaji Bulanan</h1>
        <p className="text-14 text-muted-foreground">
          {jumlahProfil} karyawan punya data gaji. Absen, telat, dan alpa diambil otomatis dari Hub.{" "}
          {!jumlahProfil && <Link href="/payroll/karyawan" className="text-primary underline">Isi data gaji karyawan dulu</Link>}
        </p>
      </div>
      <PeriodeBaru />
      <div className="divide-y rounded-lg border bg-card">
        {!periode.length && <p className="p-6 text-center text-14 text-muted-foreground">Belum ada periode gaji.</p>}
        {periode.map((p) => (
          <Link key={p.id} href={`/payroll/${p.id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-muted">
            <span>
              <b>{p.jenis === "THR" ? "THR" : "Gaji"} {bulanNama(p.bulan)}</b>
              <span className="block text-12 text-muted-foreground">{p.slip.length} karyawan · {STATUS_LABEL[p.status]}</span>
            </span>
            <b className="tabular-nums">{rupiah(p.slip.reduce((t, s) => t + s.neto, 0))}</b>
          </Link>
        ))}
      </div>
    </div>
  );
}

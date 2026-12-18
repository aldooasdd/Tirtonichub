import { notFound } from "next/navigation";
import { requirePayroll } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { rekeningBayar } from "@/server/akuntansi";
import { PeriodeDetail } from "@/components/payroll/payroll-client";
import type { Hasil, Input } from "@/lib/payroll";

export const dynamic = "force-dynamic";

export default async function PeriodePage({ params }: { params: Promise<{ id: string }> }) {
  await requirePayroll();
  const { id } = await params;
  const p = await prisma.gajiPeriode.findUnique({
    where: { id },
    include: { slip: { include: { user: { select: { fullName: true, branch: { select: { name: true } }, gajiProfil: { select: { bank: true, noRek: true, atasNama: true } } } } } } },
  });
  if (!p) notFound();
  const fmt = (d: Date) => d.toLocaleDateString("id-ID", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
  return (
    <PeriodeDetail
      rekening={await rekeningBayar()}
      periode={{
        id: p.id,
        judul: `${p.jenis === "THR" ? "THR" : "Gaji"} ${new Date(`${p.bulan}-01T00:00:00Z`).toLocaleDateString("id-ID", { timeZone: "UTC", month: "long", year: "numeric" })}`,
        rentang: p.jenis === "THR" ? "" : `${fmt(p.mulai)} – ${fmt(p.sampai)}`,
        jenis: p.jenis,
        status: p.status,
      }}
      slips={p.slip
        .map((s) => ({
          id: s.id,
          nama: s.user.fullName,
          cabang: s.user.branch?.name ?? "—",
          input: s.input as Input,
          rincian: s.rincian as Hasil,
          neto: s.neto,
          terkirim: !!s.kirimAt,
          bank: s.user.gajiProfil?.bank ?? "",
          noRek: s.user.gajiProfil?.noRek ?? "",
          atasNama: s.user.gajiProfil?.atasNama ?? s.user.fullName,
        }))
        .sort((a, b) => a.cabang.localeCompare(b.cabang) || a.nama.localeCompare(b.nama))}
    />
  );
}

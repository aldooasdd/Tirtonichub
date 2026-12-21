// Goals sales: target individu (AkSetting "target:YYYY-MM"), capaian dari nota POS per akun sales, telat, ranking.
// Periode ikut Aturan Gaji (mis. 26–25). Dipakai Payslip → Target Sales dan Sales → Dashboard.
import { prisma } from "@/server/db";
import { rentangPeriode } from "@/lib/payroll";

const pad = (n: number) => String(n).padStart(2, "0");

/** Periode gaji berjalan (atau `bulan` YYYY-MM): tanggal kunci hari WIB (UTC midnight), inklusif. */
export async function periodeGaji(bulan?: string) {
  const s = await prisma.akSetting.findUnique({ where: { key: "payroll:aturan" } });
  const mulai = Number(s ? (JSON.parse(s.value) as { mulaiTanggal?: number }).mulaiTanggal : 1) || 1;
  let b = bulan && /^\d{4}-\d{2}$/.test(bulan) ? bulan : "";
  if (!b) {
    const now = new Date(Date.now() + 7 * 3600_000);
    let y = now.getUTCFullYear(), m = now.getUTCMonth() + 1;
    if (mulai > 1 && now.getUTCDate() >= mulai && ++m > 12) [m, y] = [1, y + 1];
    b = `${y}-${pad(m)}`;
  }
  const [dari, sampai] = rentangPeriode(b, mulai);
  return { bulan: b, dari, sampai, label: `${dari.getUTCDate()} ${dari.toLocaleDateString("id-ID", { month: "short", timeZone: "UTC" })} – ${sampai.getUTCDate()} ${sampai.toLocaleDateString("id-ID", { month: "short", year: "numeric", timeZone: "UTC" })}` };
}

/** Staf penjual aktif + target + capaian (nota offline final yang dibuat akun sales itu) + jumlah telat periode. */
export async function goals(bulan?: string) {
  const p = await periodeGaji(bulan);
  const jual = { gte: new Date(p.dari.getTime() - 7 * 3600_000), lt: new Date(p.sampai.getTime() + 17 * 3600_000) };
  const [staf, cap, telat, t] = await Promise.all([
    prisma.user.findMany({
      where: { isActive: true, roles: { some: { role: { code: { in: ["SALES", "HEAD_BRANCH", "ORDER_SPECIALIST"] } } } } },
      select: { id: true, fullName: true, branch: { select: { name: true } }, roles: { select: { role: { select: { code: true } } } } },
      orderBy: { fullName: "asc" },
    }),
    prisma.salesReport.groupBy({ by: ["salesUserId"], where: { channel: "offline", approvedAt: { not: null }, salesUserId: { not: null }, soldAt: jual }, _sum: { grandTotal: true } }),
    prisma.attendance.groupBy({ by: ["userId"], where: { date: { gte: p.dari, lte: p.sampai }, lateMinutes: { gt: 0 } }, _count: true, _sum: { lateMinutes: true } }),
    prisma.akSetting.findUnique({ where: { key: `target:${p.bulan}` } }),
  ]);
  const capaian = new Map(cap.map((c) => [c.salesUserId!, c._sum.grandTotal ?? 0]));
  const tl = new Map(telat.map((x) => [x.userId, { kali: x._count, menit: x._sum.lateMinutes ?? 0 }]));
  const target = (t ? JSON.parse(t.value) : {}) as Record<string, number>;
  // os = Order Specialist (admin marketplace): target & capaiannya hanya terlihat sesama OS.
  const rows = staf.map((u) => ({ id: u.id, nama: u.fullName, cabang: u.branch?.name ?? "—", os: u.roles.some((r) => r.role.code === "ORDER_SPECIALIST") && !u.roles.some((r) => ["SALES", "HEAD_BRANCH"].includes(r.role.code)), target: target[u.id] ?? 0, capaian: capaian.get(u.id) ?? 0, telat: tl.get(u.id) ?? { kali: 0, menit: 0 } }));
  const nama = await prisma.user.findMany({ where: { id: { in: telat.map((x) => x.userId) } }, select: { id: true, fullName: true, branch: { select: { name: true } } } });
  const telatSemua = nama.map((u) => ({ id: u.id, nama: u.fullName, cabang: u.branch?.name ?? "—", ...tl.get(u.id)! })).sort((a, b) => b.kali - a.kali || b.menit - a.menit);
  return { periode: p, rows, target, telatSemua };
}

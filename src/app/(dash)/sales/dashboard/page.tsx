import { requireAuth } from "@/server/auth/rbac";
import { isSuperRole } from "@/lib/roles";
import { prisma } from "@/server/db";
import { goals } from "@/server/sales-goals";
import { rupiah, type Hasil } from "@/lib/payroll";
import { KlaimPanel, type KlaimRow } from "@/components/sales/klaim-client";

export const dynamic = "force-dynamic";

const pct = (a: number, t: number) => (t ? Math.round((a / t) * 100) : 0);
const Bar = ({ v }: { v: number }) => (
  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
    <div className={`h-full rounded-full ${v >= 100 ? "bg-success" : "bg-foreground/70"}`} style={{ width: `${Math.min(100, v)}%` }} />
  </div>
);

const JATAH_CUTI = 12; // hari/tahun, hanya gaji pokok > Rp2,6 jt (Revisi 2 Finance, 21 Des 2026)
const GAJI_MIN_CUTI = 2_600_000;

/** Sisa cuti tahun berjalan: jatah − hari cuti (roster CUTI / absen LEAVE). null = belum dapat jatah. */
async function sisaCuti(userId: string) {
  const prof = await prisma.gajiProfil.findUnique({ where: { userId }, select: { gajiPokok: true } });
  if (!prof || prof.gajiPokok <= GAJI_MIN_CUTI) return null;
  const y = new Date(Date.now() + 7 * 3600_000).getUTCFullYear();
  const tahun = { gte: new Date(Date.UTC(y, 0, 1)), lt: new Date(Date.UTC(y + 1, 0, 1)) };
  const [roster, absen] = await Promise.all([
    prisma.shift.findMany({ where: { userId, date: tahun, code: "CUTI" }, select: { date: true } }),
    prisma.attendance.findMany({ where: { userId, date: tahun, status: "LEAVE" }, select: { date: true } }),
  ]);
  const dipakai = new Set([...roster, ...absen].map((x) => x.date.toISOString().slice(0, 10))).size;
  return { tahun: y, dipakai, sisa: Math.max(0, JATAH_CUTI - dipakai) };
}

/** Dashboard semua staf: goals (target, telat, ranking, product knowledge), pengajuan, payslip sendiri.
 *  Hak lihat (Revisi 2 Finance): Kepala Cabang = staf cabangnya; staf = dirinya; OS = sesama OS; Boss/Admin = semua. */
export default async function SalesDashboardPage() {
  const ctx = await requireAuth();
  const semua = isSuperRole(ctx.activeRole);
  const kepala = semua || ctx.allRoles.includes("HEAD_BRANCH");
  const os = ctx.allRoles.includes("ORDER_SPECIALIST");
  const [g, slips, milik, antrean, cuti, aturan] = await Promise.all([
    goals(),
    prisma.gajiSlip.findMany({ where: { userId: ctx.userId, periode: { status: { in: ["FINAL", "DIBAYAR"] } } }, include: { periode: true }, orderBy: { periode: { mulai: "desc" } }, take: 6 }),
    prisma.klaim.findMany({ where: { userId: ctx.userId }, orderBy: { createdAt: "desc" }, take: 20 }),
    kepala ? prisma.klaim.findMany({ where: { jenis: "LEMBUR", status: "PENDING", ...(semua ? {} : { user: { branchId: ctx.branchId } }) }, include: { user: { select: { fullName: true } } }, orderBy: { tanggal: "asc" } }) : null,
    sisaCuti(ctx.userId),
    prisma.akSetting.findUnique({ where: { key: "payroll:aturan" } }),
  ]);
  const mulaiTgl = Number(aturan ? (JSON.parse(aturan.value) as { mulaiTanggal?: number }).mulaiTanggal : 1) || 1;
  const row = (k: NonNullable<typeof antrean>[number] | (typeof milik)[number]): KlaimRow => ({
    id: k.id, nama: "user" in k ? k.user.fullName : undefined, jenis: k.jenis, tanggal: k.tanggal.toISOString().slice(0, 10), jam: k.jam, jumlah: k.jumlah, ket: k.ket, kegiatan: k.kegiatan, status: k.status, catatan: k.catatan,
  });
  const saya = g.rows.find((r) => r.id === ctx.userId);
  const cabangSaya = saya?.cabang;
  const telatSaya = g.telatSemua.find((t) => t.id === ctx.userId);
  // Target: Boss/Admin semua; Kepala Cabang staf cabangnya; OS sesama OS; staf lain hanya kartu dirinya.
  const tim = g.rows
    .filter((r) => semua || (kepala && !r.os && r.cabang === cabangSaya) || (os && r.os))
    .sort((a, b) => a.cabang.localeCompare(b.cabang) || pct(b.capaian, b.target) - pct(a.capaian, a.target));
  const judulTim = semua ? "semua" : os && !kepala ? "Order Specialist" : cabangSaya;
  // Tampil ke semua: capaian target tertinggi (staf toko) & telat terbanyak.
  const toko = g.rows.filter((r) => !r.os);
  const juara = [...toko].sort((a, b) => pct(b.capaian, b.target) - pct(a.capaian, a.target) || b.capaian - a.capaian)[0];
  const palingTelat = g.telatSemua[0];
  const telatTim = semua ? g.telatSemua : kepala ? g.telatSemua.filter((t) => t.cabang === cabangSaya) : null;
  const bulanNama = (b: string) => new Date(`${b}-01T00:00:00Z`).toLocaleDateString("id-ID", { timeZone: "UTC", month: "long", year: "numeric" });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-24 font-semibold">Dashboard Sales</h1>
        <p className="mt-1 text-14 text-muted-foreground">Periode {g.periode.label}{mulaiTgl > 1 ? ` · gaji dihitung tgl ${mulaiTgl} sampai tgl ${mulaiTgl - 1} bulan berikutnya` : ""}</p>
      </div>

      <div className="grid gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
        <div className="bg-card p-5">
          <p className="text-12 text-muted-foreground">Capaian saya</p>
          <p className="mt-1 text-32 font-semibold tabular-nums">{rupiah(saya?.capaian ?? 0)}</p>
          {saya?.target ? (
            <div className="mt-2 space-y-1">
              <Bar v={pct(saya.capaian, saya.target)} />
              <p className="text-12 tabular-nums text-muted-foreground">{pct(saya.capaian, saya.target)}% dari target {rupiah(saya.target)}</p>
            </div>
          ) : (
            <p className="mt-1 text-12 text-muted-foreground">{saya ? "Target belum diisi HR" : "Tidak ada target sales"}</p>
          )}
        </div>
        <div className="bg-card p-5">
          <p className="text-12 text-muted-foreground">Capaian target tertinggi</p>
          <p className="mt-1 text-20 font-medium">{juara?.capaian ? juara.nama : "—"}</p>
          {juara?.capaian ? <p className="mt-1 text-12 tabular-nums text-muted-foreground">{juara.cabang.replace(/^Tirtonic\s+/i, "")} · {juara.target ? `${pct(juara.capaian, juara.target)}%` : rupiah(juara.capaian)}</p> : null}
        </div>
        <div className="bg-card p-5">
          <p className="text-12 text-muted-foreground">Telat terbanyak</p>
          <p className="mt-1 text-20 font-medium">{palingTelat ? palingTelat.nama : "—"}</p>
          {palingTelat ? <p className="mt-1 text-12 tabular-nums text-muted-foreground">{palingTelat.kali}× · {palingTelat.menit} menit</p> : null}
        </div>
        <div className="bg-card p-5">
          <p className="text-12 text-muted-foreground">Telat saya</p>
          <p className="mt-1 text-24 font-medium tabular-nums">{telatSaya?.kali ?? 0} kali</p>
          <p className="mt-1 text-12 tabular-nums text-muted-foreground">{telatSaya?.menit ?? 0} menit periode ini</p>
        </div>
        <div className="bg-card p-5">
          <p className="text-12 text-muted-foreground">Sisa cuti {cuti?.tahun ?? ""}</p>
          {cuti ? (
            <>
              <p className="mt-1 text-24 font-medium tabular-nums">{cuti.sisa} hari</p>
              <p className="mt-1 text-12 tabular-nums text-muted-foreground">Terpakai {cuti.dipakai} dari {JATAH_CUTI}</p>
            </>
          ) : (
            <p className="mt-1 text-14 text-muted-foreground">Belum dapat jatah cuti</p>
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        {tim.length ? <section className="overflow-x-auto rounded-2xl border bg-card">
          <h2 className="p-5 pb-3 text-16 font-medium">Target individu {judulTim}</h2>
          <table className="w-full text-14">
            <thead><tr className="border-y text-left text-12 text-muted-foreground">{["Nama", "Cabang", "Target", "Capaian", ""].map((h, i) => <th key={i} className={`px-5 py-2 font-normal ${i === 2 || i === 3 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
            <tbody>
              {tim.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="px-5 py-2.5">{r.nama}</td>
                  <td className="px-5 py-2.5 text-muted-foreground">{r.cabang.replace(/^Tirtonic\s+/i, "")}</td>
                  <td className="whitespace-nowrap px-5 py-2.5 text-right tabular-nums text-muted-foreground">{r.target ? rupiah(r.target) : "—"}</td>
                  <td className="whitespace-nowrap px-5 py-2.5 text-right tabular-nums">{rupiah(r.capaian)}</td>
                  <td className="w-32 px-5 py-2.5">{r.target ? <Bar v={pct(r.capaian, r.target)} /> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section> : <div />}

        <div className="space-y-5">
          {telatTim && <section className="rounded-2xl border bg-card">
            <h2 className="p-5 pb-3 text-16 font-medium">Telat staf {semua ? "semua cabang" : cabangSaya}</h2>
            <ul className="max-h-72 overflow-y-auto border-t text-14">
              {telatTim.map((t) => (
                <li key={t.nama} className="flex justify-between gap-3 border-b px-5 py-2 last:border-0">
                  <span className="truncate">{t.nama} <span className="text-muted-foreground">· {t.cabang.replace(/^Tirtonic\s+/i, "")}</span></span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{t.kali}× · {t.menit} mnt</span>
                </li>
              ))}
              {!telatTim.length && <li className="px-5 py-3 text-muted-foreground">Belum ada yang telat</li>}
            </ul>
          </section>}
          <section className="rounded-2xl border bg-card p-5">
            <h2 className="text-16 font-medium">Product knowledge</h2>
            <p className="mt-1 text-14 text-muted-foreground">Nilai test bulanan tampil di sini setelah soal test dibuat</p>
          </section>
        </div>
      </div>

      <KlaimPanel milik={milik.map(row)} antrean={antrean ? antrean.map(row) : null} />

      <section className="space-y-3">
        <h2 className="text-16 font-medium">Payslip saya</h2>
        {mulaiTgl > 1 && <p className="text-12 text-muted-foreground">Perhitungan gaji dari tgl {mulaiTgl} sampai tgl {mulaiTgl - 1} bulan berikutnya</p>}
        {!slips.length && <p className="text-14 text-muted-foreground">Belum ada slip gaji yang final</p>}
        {slips.map((s) => {
          const r = s.rincian as Hasil;
          return (
            <details key={s.id} className="rounded-2xl border bg-card">
              <summary className="flex cursor-pointer items-center justify-between gap-3 p-5">
                <span>{s.periode.jenis === "THR" ? "THR" : "Gaji"} {bulanNama(s.periode.bulan)} <span className="text-12 text-muted-foreground">· {s.periode.status === "DIBAYAR" ? "Dibayar" : "Final"}</span></span>
                <span className="text-16 font-medium tabular-nums">{rupiah(s.neto)}</span>
              </summary>
              <div className="grid gap-6 border-t p-5 text-14 sm:grid-cols-2">
                {[["Pendapatan", r.pendapatan], ["Potongan", r.potongan]].map(([judul, b]) => (
                  <div key={judul as string}>
                    <p className="mb-2 text-12 text-muted-foreground">{judul as string}</p>
                    {(b as Hasil["pendapatan"]).map((x, i) => (
                      <div key={i} className="flex justify-between gap-3 py-0.5"><span>{x.nama}</span><span className="tabular-nums">{rupiah(x.nominal)}</span></div>
                    ))}
                  </div>
                ))}
              </div>
            </details>
          );
        })}
      </section>
    </div>
  );
}

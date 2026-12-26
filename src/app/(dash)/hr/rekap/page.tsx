import { redirect } from "next/navigation";
import { ABSEN_ON } from "@/lib/flags";
import { requireHr } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { fmtWIB } from "@/lib/datetime";
import { dailyRekap, monthlyRekap, periodeGaji, rentangHari } from "@/server/attendance/rekap";
import { fileUrl } from "@/server/storage";
import { SubmitButton } from "@/components/ui/submit-button";

const STATUS_LABEL: Record<string, string> = {
  ON_TIME: "Tepat waktu",
  LATE: "Terlambat",
  ABSENT: "Belum/Tidak absen",
  LEAVE: "Cuti",
  SICK: "Sakit",
  PERMIT: "Izin",
  HOLIDAY: "Libur",
  OFF: "Libur (jadwal)",
};

function todayKeyStr(): string {
  const w = new Date(Date.now() + 7 * 3600 * 1000);
  return w.toISOString().slice(0, 10);
}

export default async function RekapPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; branch?: string; view?: string; dari?: string; sampai?: string }>;
}) {
  if (!ABSEN_ON) redirect("/beranda");
  await requireHr();
  const sp = await searchParams;
  const view = sp.view === "bulanan" ? "bulanan" : "harian";
  const branchId = sp.branch || undefined;
  const branches = await prisma.branch.findMany({ orderBy: { name: "asc" } });

  const dateStr = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : todayKeyStr();
  // Bulanan = rentang bebas; bawaan periode gaji 26–25 yang memuat hari ini.
  const pg = periodeGaji(new Date(Date.now() + 7 * 3600_000 - 5 * 86_400_000).toISOString().slice(0, 10)); // ponytail: mundur 5 hari → tgl 26–30 masih tampil periode yang baru tutup (waktu HR hitung gaji)
  const [dari, sampai] = rentangHari(sp.dari ?? "", sp.sampai ?? "") ? [sp.dari!, sp.sampai!] : [pg.dari, pg.sampai];


  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-24 font-semibold">Rekap Absen</h1>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
        <label className="flex flex-col gap-1 text-14">
          Tampilan
          <select name="view" defaultValue={view} className="h-9 rounded-md border bg-background px-2">
            <option value="harian">Harian</option>
            <option value="bulanan">Periode (gaji 26–25)</option>
          </select>
        </label>
        {view === "harian" ? (
          <label className="flex flex-col gap-1 text-14">
            Tanggal
            <input type="date" name="date" defaultValue={dateStr} className="h-9 rounded-md border bg-background px-2" />
          </label>
        ) : (
          <>
            <label className="flex flex-col gap-1 text-14">
              Dari
              <input type="date" name="dari" defaultValue={dari} className="h-9 rounded-md border bg-background px-2" />
            </label>
            <label className="flex flex-col gap-1 text-14">
              Sampai
              <input type="date" name="sampai" defaultValue={sampai} className="h-9 rounded-md border bg-background px-2" />
            </label>
          </>
        )}
        <label className="flex flex-col gap-1 text-14">
          Cabang
          <select name="branch" defaultValue={branchId ?? ""} className="h-9 rounded-md border bg-background px-2">
            <option value="">Semua cabang</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <SubmitButton type="submit">Terapkan</SubmitButton>
        {/* Export memakai isian form saat ini, jadi tidak perlu klik Terapkan dulu. */}
        <SubmitButton type="submit" variant="secondary" formAction="/hr/rekap/export">Export Excel</SubmitButton>
      </form>

      {view === "harian" ? (
        <DailyView date={dateStr} branchId={branchId} />
      ) : (
        <MonthlyView dari={dari} sampai={sampai} branchId={branchId} />
      )}
    </div>
  );
}

async function DailyView({ date, branchId }: { date: string; branchId?: string }) {
  const dateKey = new Date(date + "T00:00:00Z");
  const { rows, summary } = await dailyRekap(dateKey, branchId);
  const fotoUrls = await Promise.all(
    rows.map((r) => (r.checkInPhotoKey ? fileUrl(r.checkInPhotoKey) : Promise.resolve(null))),
  );

  return (
    <>
      <div className="flex flex-wrap gap-2 text-14">
        <Chip label="Tepat waktu" value={summary.onTime} />
        <Chip label="Terlambat" value={summary.late} />
        <Chip label="Belum/Tidak absen" value={summary.absent} />
        <Chip label="Izin" value={summary.permit} />
        <Chip label="Sakit" value={summary.sick} />
        <Chip label="Cuti" value={summary.leave} />
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-14">
          <thead className="text-muted-foreground">
            <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-left">
              <th>Nama</th>
              <th>Cabang</th>
              <th>Jadwal</th>
              <th>Masuk</th>
              <th>Pulang</th>
              <th>Status</th>
              <th>Foto</th>
              <th>Lokasi</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.userId} className="border-t [&>td]:px-3 [&>td]:py-2">
                <td className="font-medium">{r.name}</td>
                <td className="text-muted-foreground">{r.branch ?? "—"}</td>
                <td className="text-muted-foreground">{r.jadwal ?? "—"}</td>
                <td>
                  {r.checkInAt ? fmtWIB(r.checkInAt) : "—"}
                  {r.earlyMinutes > 0 ? <span className="text-11 text-emerald-600"> ({r.earlyMinutes}m awal)</span> : ""}
                </td>
                <td>{r.checkOutAt ? fmtWIB(r.checkOutAt) : "—"}</td>
                <td>
                  {STATUS_LABEL[r.status]}
                  {r.status === "LATE" ? ` ${r.lateMinutes}m` : ""}
                </td>
                <td>
                  {fotoUrls[i] ? (
                    <a href={fotoUrls[i]!} target="_blank" className="text-brand underline">
                      Lihat
                    </a>
                  ) : (
                    "—"
                  )}
                </td>
                <td>
                  {r.checkInLat != null && r.checkInLng != null ? (
                    <a
                      href={`https://www.google.com/maps?q=${r.checkInLat},${r.checkInLng}`}
                      target="_blank"
                      className="text-brand underline"
                    >
                      Peta
                    </a>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

async function MonthlyView({ dari, sampai, branchId }: { dari: string; sampai: string; branchId?: string }) {
  const rows = await monthlyRekap(dari, sampai, branchId);
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-14">
        <thead className="text-muted-foreground">
          <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-left">
            <th>Nama</th>
            <th className="text-right">Hadir</th>
            <th className="text-right">Telat</th>
            <th className="text-right">Menit telat</th>
            <th className="text-right">Izin</th>
            <th className="text-right">Sakit</th>
            <th className="text-right">Cuti</th>
            <th className="text-right">Total jam</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.userId} className="border-t [&>td]:px-3 [&>td]:py-2 [&>td:not(:first-child)]:text-right">
              <td className="font-medium">{r.name}</td>
              <td>{r.hadir}</td>
              <td>{r.telat}</td>
              <td>{r.telatMenit}</td>
              <td>{r.izin}</td>
              <td>{r.sakit}</td>
              <td>{r.cuti}</td>
              <td>{r.totalJam}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Chip({ label, value }: { label: string; value: number }) {
  return (
    <span className="rounded-md bg-muted px-3 py-1.5">
      {label}: <b>{value}</b>
    </span>
  );
}

import { prisma } from "@/server/db";
import { SHIFTS, isShiftCode, type ShiftCode } from "@/lib/shift";
import { defaultShift } from "@/lib/shift-default";
import { parseHHMM, wibMinutesOfDay } from "@/server/attendance/logic";

export type DailyRow = {
  userId: string;
  name: string;
  branch: string | null;
  checkInAt: Date | null;
  checkOutAt: Date | null;
  status: string;
  lateMinutes: number;
  earlyMinutes: number; // menit masuk sebelum jam shift (absen awal, maks 60)
  jadwal: string | null; // "HH:MM–HH:MM" shift kerja hari itu
  kode: string | null; // kode shift roster hari itu (P, S, IZIN, CUTI, …)
  checkInLat: number | null;
  checkInLng: number | null;
  checkInPhotoKey: string | null;
};

const attendingUsers = {
  isActive: true,
  roles: { some: { role: { code: { not: "BOSS" as const } } } },
};

/** Rekap absen satu hari (semua karyawan yang wajib absen), opsional filter cabang. */
export async function dailyRekap(date: Date, branchId?: string) {
  const [{ rows, holiday }] = await rekapDays([date], branchId);
  const summary = {
    onTime: rows.filter((r) => r.status === "ON_TIME").length,
    late: rows.filter((r) => r.status === "LATE").length,
    absent: rows.filter((r) => r.status === "ABSENT").length,
    permit: rows.filter((r) => r.status === "PERMIT").length,
    sick: rows.filter((r) => r.status === "SICK").length,
    leave: rows.filter((r) => r.status === "LEAVE").length,
    holiday: rows.filter((r) => r.status === "HOLIDAY").length,
  };
  return { rows, summary, isHoliday: holiday };
}

/** Rekap banyak hari sekaligus (export bulanan): 4 query untuk semua hari, logika status sama dengan rekap harian.
 *  Karyawan nonaktif/pindah ikut, tapi hanya di hari yang ada catatan absennya. */
export async function rekapDays(dates: Date[], branchId?: string): Promise<{ date: Date; rows: DailyRow[]; holiday: boolean }[]> {
  if (!dates.length) return [];
  const range = { gte: dates.reduce((a, b) => (a < b ? a : b)), lte: dates.reduce((a, b) => (a > b ? a : b)) };
  const inRange = { date: range, ...(branchId ? { user: { branchId } } : {}) };
  const [users, atts, holidays] = await Promise.all([
    prisma.user.findMany({
      where: { OR: [{ ...attendingUsers, ...(branchId ? { branchId } : {}) }, { attendances: { some: inRange } }] },
      include: { branch: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.attendance.findMany({ where: inRange }),
    prisma.holiday.findMany({ where: { date: range }, select: { date: true } }),
  ]);
  const wajib = new Set(
    (await prisma.user.findMany({ where: { ...attendingUsers, ...(branchId ? { branchId } : {}) }, select: { id: true } })).map((u) => u.id),
  );
  const shifts = await prisma.shift.findMany({ where: { date: range, userId: { in: users.map((u) => u.id) } }, select: { userId: true, date: true, code: true } });
  const k = (userId: string, d: Date) => `${userId}|${d.toISOString().slice(0, 10)}`;
  const att = new Map(atts.map((a) => [k(a.userId, a.date), a]));
  const shift = new Map(shifts.map((s) => [k(s.userId, s.date), s.code]));
  const libur = new Set(holidays.map((h) => h.date.toISOString().slice(0, 10)));

  return dates.map((date) => {
    const holiday = libur.has(date.toISOString().slice(0, 10));
    const rows: DailyRow[] = [];
    for (const u of users) {
      const a = att.get(k(u.id, date));
      if (!a && !wajib.has(u.id)) continue;
      // Shift kerja efektif hari itu (Shift tersimpan ?? pola PDF).
      const code = shift.get(k(u.id, date)) ?? defaultShift(u.fullName, date.getUTCDate(), date.getUTCDay());
      const def = code && isShiftCode(code) ? SHIFTS[code as ShiftCode] : null;
      const status = a?.status ?? (holiday ? "HOLIDAY" : def?.working ? "ABSENT" : "OFF");
      // Menit absen awal: hanya saat tepat waktu & masuk sebelum jam shift.
      let earlyMinutes = 0;
      if (a?.checkInAt && a.status === "ON_TIME" && def?.working && def.start) {
        const diff = parseHHMM(def.start) - wibMinutesOfDay(a.checkInAt);
        if (diff > 0) earlyMinutes = diff;
      }
      rows.push({
        userId: u.id,
        name: u.fullName,
        branch: u.branch?.name ?? null,
        checkInAt: a?.checkInAt ?? null,
        checkOutAt: a?.checkOutAt ?? null,
        status,
        lateMinutes: a?.lateMinutes ?? 0,
        earlyMinutes,
        jadwal: def?.working && def.start && def.end ? `${def.start}–${def.end}` : null,
        kode: code ?? null,
        checkInLat: a?.checkInLat ?? null,
        checkInLng: a?.checkInLng ?? null,
        checkInPhotoKey: a?.checkInPhotoKey ?? null,
      });
    }
    return { date, rows, holiday };
  });
}

export type MonthlyRow = {
  userId: string;
  name: string;
  hadir: number;
  telat: number;
  telatMenit: number;
  izin: number;
  sakit: number;
  cuti: number;
  totalJam: number;
};

/** Periode gaji 26 → 25 (bulan gaji = bulan tanggal 25-nya) yang memuat tanggal `hari` (YYYY-MM-DD). */
export function periodeGaji(hari: string): { dari: string; sampai: string } {
  const [y, m, d] = hari.split("-").map(Number);
  const akhir = new Date(Date.UTC(y, m - 1 + (d >= 26 ? 1 : 0), 25));
  const awal = new Date(Date.UTC(akhir.getUTCFullYear(), akhir.getUTCMonth() - 1, 26));
  return { dari: awal.toISOString().slice(0, 10), sampai: akhir.toISOString().slice(0, 10) };
}
/** Daftar tanggal dari..sampai (inklusif), maks 92 hari. Tanggal tidak sah → null. */
export function rentangHari(dari: string, sampai: string): string[] | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dari) || !/^\d{4}-\d{2}-\d{2}$/.test(sampai) || dari > sampai) return null;
  const out: string[] = [];
  for (let t = Date.parse(dari + "T00:00:00Z"); t <= Date.parse(sampai + "T00:00:00Z") && out.length < 92; t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/** Rekap per karyawan untuk rentang tanggal [dari, sampai] (YYYY-MM-DD, inklusif). */
export async function monthlyRekap(dari: string, sampai: string, branchId?: string) {
  const start = new Date(dari + "T00:00:00Z");
  const end = new Date(Date.parse(sampai + "T00:00:00Z") + 86_400_000);
  const users = await prisma.user.findMany({
    where: { ...attendingUsers, ...(branchId ? { branchId } : {}) },
    orderBy: { fullName: "asc" },
  });
  const atts = await prisma.attendance.findMany({
    where: { userId: { in: users.map((u) => u.id) }, date: { gte: start, lt: end } },
  });
  const byUser = new Map<string, typeof atts>();
  for (const a of atts) {
    const arr = byUser.get(a.userId) ?? [];
    arr.push(a);
    byUser.set(a.userId, arr);
  }

  const rows: MonthlyRow[] = users.map((u) => {
    const list = byUser.get(u.id) ?? [];
    let hadir = 0,
      telat = 0,
      telatMenit = 0,
      izin = 0,
      sakit = 0,
      cuti = 0,
      totalMs = 0;
    for (const a of list) {
      if (a.status === "ON_TIME" || a.status === "LATE") hadir++;
      if (a.status === "LATE") {
        telat++;
        telatMenit += a.lateMinutes;
      }
      if (a.status === "PERMIT") izin++;
      if (a.status === "SICK") sakit++;
      if (a.status === "LEAVE") cuti++;
      if (a.checkInAt && a.checkOutAt) totalMs += a.checkOutAt.getTime() - a.checkInAt.getTime();
    }
    return {
      userId: u.id,
      name: u.fullName,
      hadir,
      telat,
      telatMenit,
      izin,
      sakit,
      cuti,
      totalJam: Math.round((totalMs / 3_600_000) * 10) / 10,
    };
  });
  return rows;
}

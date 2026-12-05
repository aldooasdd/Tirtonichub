import { prisma } from "@/server/db";
import { studioWaSend } from "@/server/push/wa"; // jalur WA yang sama dengan notifikasi Studio (n8n / GOWA sesuai .env)
import { ROLE_CODES, type RoleCode } from "@/lib/roles";

/** Role yang boleh mengumumkan event kalender lewat WA. */
export const PENGUMUM: RoleCode[] = ["BOSS", "ADMIN", "MEDIA"];
export const bersihkanRole = (xs: unknown): RoleCode[] =>
  Array.isArray(xs) ? [...new Set(xs.filter((x): x is RoleCode => (ROLE_CODES as readonly string[]).includes(String(x))))] : [];

const H24 = 24 * 3600_000;
const tgl = (d: Date) => d.toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", weekday: "long", day: "numeric", month: "long", year: "numeric" });
const jam = (d: Date) => d.toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });

type Ev = { title: string; description: string | null; category: string | null; startTime: Date; endTime: Date; notifyRoles: string[]; createdById: string };

/** Kirim WA event ke semua karyawan aktif ber-role notifyRoles. Return jumlah terkirim. */
export async function kabariEvent(ev: Ev, jenis: "baru" | "besok"): Promise<number> {
  const roles = bersihkanRole(ev.notifyRoles);
  if (!roles.length) return 0;
  const [users, pembuat] = await Promise.all([
    prisma.user.findMany({ where: { isActive: true, roles: { some: { role: { code: { in: roles } } } } }, select: { waNumber: true } }),
    prisma.user.findUnique({ where: { id: ev.createdById }, select: { fullName: true } }),
  ]);
  const sehari = tgl(ev.startTime) === tgl(ev.endTime);
  const waktu = sehari
    ? `${tgl(ev.startTime)}, ${jam(ev.startTime)}–${jam(ev.endTime)} WIB`
    : `${tgl(ev.startTime)} ${jam(ev.startTime)} – ${tgl(ev.endTime)} ${jam(ev.endTime)} WIB`;
  const pesan = [
    jenis === "baru" ? `📅 *${ev.category || "Event"} baru: ${ev.title}*` : `⏰ *Pengingat besok: ${ev.title}*`,
    `🗓 ${waktu}`,
    ev.description?.trim() ? `\nKegiatan:\n${ev.description.trim()}` : "",
    `\nDari ${pembuat?.fullName ?? "Tirtonic Hub"} · lihat di Tirtonic Hub → Kalender`,
  ].filter(Boolean).join("\n");
  const nomor = [...new Set(users.map((u) => u.waNumber).filter(Boolean))];
  const hasil = await Promise.all(nomor.map((n) => studioWaSend(n, pesan)));
  return hasil.filter(Boolean).length;
}

/** Tiap menit: pengingat H-1 (≤24 jam sebelum mulai) untuk event yang punya penerima. */
export async function kalenderTick(now = new Date()) {
  const evs = await prisma.calendarEvent.findMany({
    where: { remindedAt: null, NOT: { notifyRoles: { isEmpty: true } }, startTime: { gt: now, lte: new Date(now.getTime() + H24) } },
    take: 20,
  });
  for (const ev of evs) {
    // tandai dulu → tak dobel walau WA lambat / server restart
    const { count } = await prisma.calendarEvent.updateMany({ where: { id: ev.id, remindedAt: null }, data: { remindedAt: now } });
    if (count) await kabariEvent(ev, "besok");
  }
}

/** Event dibuat < 24 jam sebelum mulai: WA "baru" sudah cukup, pengingat H-1 dilewati. */
export const sudahDekat = (start: Date, now = new Date()) => start.getTime() - now.getTime() <= H24;

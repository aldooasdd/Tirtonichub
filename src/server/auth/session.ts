import { cookies } from "next/headers";
import type { RoleCode } from "@/generated/prisma";
import { prisma } from "@/server/db";
import { pickDefaultRole } from "@/lib/roles";
import { hashValue, randomToken } from "./hash";

const COOKIE = "session";
/** Token sesi Boss/Admin asli selama "Login sebagai" karyawan. */
const COOKIE_ASLI = "session_asli";
const MENYAMAR_MS = 8 * 3_600_000; // ponytail: sesi "Login sebagai" maks 8 jam, tak diperpanjang
const TTL_DAYS = Number(process.env.SESSION_TTL_DAYS) || 7;
const TTL_MS = TTL_DAYS * 86_400_000;

export type SessionData = {
  sessionId: string;
  user: { id: string; fullName: string; email: string; branchId: string | null };
  roles: RoleCode[];
  activeRole: RoleCode | null;
};

/** Buat sesi untuk user, set cookie. Role aktif = role itu jika cuma 1, else null. */
export async function createSession(
  userId: string,
  meta: { userAgent?: string | null; ip?: string | null },
  opts: { menyamar?: boolean } = {},
) {
  const roles = await prisma.userRole.findMany({
    where: { userId },
    include: { role: true },
  });
  const codes = roles.map((r) => r.role.code);
  const activeRoleCode = codes.length === 1 ? codes[0] : null;

  const token = randomToken();
  const session = await prisma.session.create({
    data: {
      userId,
      tokenHash: hashValue(token),
      activeRoleCode,
      userAgent: meta.userAgent,
      ip: meta.ip,
      expiresAt: new Date(Date.now() + (opts.menyamar ? MENYAMAR_MS : TTL_MS)),
    },
  });

  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: opts.menyamar ? MENYAMAR_MS / 1000 : TTL_DAYS * 86_400,
  });
  if (!opts.menyamar) jar.delete(COOKIE_ASLI); // login biasa → tak ada jalan balik ke sesi lama

  return { sessionId: session.id, activeRole: activeRoleCode, rolesCount: codes.length };
}

/** Baca sesi dari cookie. Null jika tidak ada / kedaluwarsa / dicabut / user nonaktif. */
export async function getSession(): Promise<SessionData | null> {
  return sesiDariToken((await cookies()).get(COOKIE)?.value);
}

async function sesiDariToken(token: string | undefined): Promise<SessionData | null> {
  if (!token) return null;

  const now = new Date();
  const session = await prisma.session.findFirst({
    where: { tokenHash: hashValue(token), revokedAt: null, expiresAt: { gt: now } },
    include: { user: { include: { roles: { include: { role: true } } } } },
  });
  if (!session || !session.user.isActive) return null;

  // ponytail: sliding expiry di DB, throttle 1 jam. Cookie maxAge diperbarui saat aksi.
  if (now.getTime() - session.lastActiveAt.getTime() > 3_600_000) {
    await prisma.session.update({
      where: { id: session.id },
      data: { lastActiveAt: now, expiresAt: new Date(now.getTime() + TTL_MS) },
    });
  }

  return {
    sessionId: session.id,
    user: {
      id: session.user.id,
      fullName: session.user.fullName,
      email: session.user.email,
      branchId: session.user.branchId,
    },
    roles: session.user.roles.map((r) => r.role.code),
    // Tanpa layar "Pilih role": multi-role langsung dapat default (semua fitur digabung di sidebar).
    activeRole: session.activeRoleCode ?? pickDefaultRole(session.user.roles.map((r) => r.role.code)),
  };
}

/** Set role aktif (harus salah satu role user). Dipanggil dari Server Action. */
export async function setActiveRole(sessionId: string, role: RoleCode) {
  await prisma.session.update({
    where: { id: sessionId },
    data: { activeRoleCode: role },
  });
}

/** Logout: cabut sesi sekarang (+ sesi asli bila sedang "Login sebagai") + hapus cookie. */
export async function destroyCurrentSession() {
  const jar = await cookies();
  const tokens = [jar.get(COOKIE)?.value, jar.get(COOKIE_ASLI)?.value].filter((t): t is string => !!t);
  if (tokens.length) {
    await prisma.session.updateMany({
      where: { tokenHash: { in: tokens.map(hashValue) }, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  jar.delete(COOKIE);
  jar.delete(COOKIE_ASLI);
}

/** Sesi Boss/Admin asli saat sedang "Login sebagai" karyawan; null bila tidak menyamar. */
export async function sesiAsli(): Promise<SessionData | null> {
  return sesiDariToken((await cookies()).get(COOKIE_ASLI)?.value);
}

/** Mulai "Login sebagai": simpan token sesi sekarang di cookie asli, buat sesi target. Caller sudah cek izin. */
export async function mulaiMenyamar(targetId: string, meta: { userAgent?: string | null; ip?: string | null }) {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) throw new Error("Tanpa sesi");
  jar.set(COOKIE_ASLI, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MENYAMAR_MS / 1000,
  });
  await createSession(targetId, { ...meta, userAgent: `login-sebagai · ${meta.userAgent ?? ""}`.slice(0, 500) }, { menyamar: true });
}

/** Akhiri "Login sebagai": cabut sesi karyawan, pulihkan sesi asli. Null bila sesi asli sudah tak berlaku. */
export async function akhiriMenyamar(): Promise<SessionData | null> {
  const jar = await cookies();
  const asliToken = jar.get(COOKIE_ASLI)?.value;
  const asli = await sesiDariToken(asliToken);
  const now = jar.get(COOKIE)?.value;
  if (now) await prisma.session.updateMany({ where: { tokenHash: hashValue(now), revokedAt: null }, data: { revokedAt: new Date() } });
  jar.delete(COOKIE_ASLI);
  if (!asli || !asliToken) {
    jar.delete(COOKIE);
    return null;
  }
  jar.set(COOKIE, asliToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: TTL_DAYS * 86_400,
  });
  return asli;
}

/** Cabut sesi user lain (admin). Caller harus sudah lolos RBAC. */
export async function revokeSession(sessionId: string) {
  await prisma.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/** Cabut semua sesi aktif seorang user (mis. saat dinonaktifkan). */
export async function revokeAllSessions(userId: string) {
  await prisma.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

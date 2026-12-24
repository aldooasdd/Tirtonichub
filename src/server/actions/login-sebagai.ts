"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/server/db";
import { requireAuth } from "@/server/auth/rbac";
import { mulaiMenyamar, akhiriMenyamar, sesiAsli } from "@/server/auth/session";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import { tolakLoginSebagai } from "@/lib/login-sebagai";

/** Boss/Admin masuk ke akun karyawan tanpa password. Izin dicek ulang di sini (bukan di klien). */
export async function loginSebagai(targetId: string): Promise<{ ok: false; message: string }> {
  const ctx = await requireAuth();
  const target = await prisma.user.findUnique({
    where: { id: String(targetId) },
    select: { id: true, fullName: true, isActive: true, roles: { select: { role: { select: { code: true } } } } },
  });
  const alasan = tolakLoginSebagai(
    { id: ctx.userId, activeRole: ctx.activeRole, sedangMenyamar: !!(await sesiAsli()) },
    target && { id: target.id, isActive: target.isActive, roles: target.roles.map((r) => r.role.code) },
  );
  if (alasan || !target) return { ok: false, message: alasan ?? "Karyawan tidak ditemukan." };

  const meta = await clientMeta();
  await logActivity({ userId: ctx.userId, activeRole: ctx.activeRole, ip: meta.ip }, { action: "login_sebagai_mulai", entity: "User", entityId: target.id, after: { nama: target.fullName } });
  await mulaiMenyamar(target.id, meta);
  redirect("/beranda");
}

/** Kembali ke akun Boss/Admin asli tanpa login ulang. */
export async function kembaliKeAkunSaya() {
  const { ip } = await clientMeta();
  const now = await requireAuth().catch(() => null);
  const asli = await akhiriMenyamar();
  if (!asli?.activeRole) redirect("/login");
  await logActivity({ userId: asli.user.id, activeRole: asli.activeRole, ip }, { action: "login_sebagai_selesai", entity: "User", entityId: now?.userId ?? null });
  redirect("/hr/karyawan");
}

"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireMenu } from "@/server/auth/akses";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import { MENU, PERAN, type Level } from "@/lib/akses";

const LEVELS: Level[] = ["none", "view", "manage"];
const isLevel = (x: unknown): x is Level => LEVELS.includes(x as Level);

/** Simpan matriks peran × menu. Nilai sama dengan bawaan → baris timpa dihapus. Hanya Owner. */
export async function simpanMatriks(fd: FormData): Promise<void> {
  const ctx = await requireMenu("peran");
  const ubah: string[] = [];
  for (const p of PERAN) {
    for (const m of MENU) {
      if (m.key === "peran") continue;
      const v = fd.get(`${p.key}:${m.key}`);
      if (!isLevel(v)) continue;
      const where = { role_menuKey: { role: p.key, menuKey: m.key } };
      if (v === m[p.key]) await prisma.aksesPeran.deleteMany({ where: { role: p.key, menuKey: m.key } });
      else await prisma.aksesPeran.upsert({ where, create: { role: p.key, menuKey: m.key, level: v }, update: { level: v } });
      ubah.push(`${p.key}:${m.key}=${v}`);
    }
  }
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "akses_peran", entity: "AksesPeran", after: { ubah } });
  revalidatePath("/", "layout");
}

/** Izin khusus 1 orang (menang atas izin peran). */
export async function simpanIzinUser(fd: FormData): Promise<void> {
  const ctx = await requireMenu("peran");
  const userId = String(fd.get("userId") ?? "");
  const menuKey = String(fd.get("menuKey") ?? "");
  const level = fd.get("level");
  if (!userId || !MENU.some((m) => m.key === menuKey && m.key !== "peran") || !isLevel(level)) return;
  await prisma.aksesUser.upsert({ where: { userId_menuKey: { userId, menuKey } }, create: { userId, menuKey, level }, update: { level } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "akses_user", entity: "AksesUser", entityId: userId, after: { menuKey, level } });
  revalidatePath("/", "layout");
}

export async function hapusIzinUser(fd: FormData): Promise<void> {
  const ctx = await requireMenu("peran");
  const id = String(fd.get("id") ?? "");
  const r = await prisma.aksesUser.delete({ where: { id } }).catch(() => null);
  if (r) {
    const { ip } = await clientMeta();
    await logActivity({ ...ctx, ip }, { action: "akses_user_hapus", entity: "AksesUser", entityId: r.userId, after: { menuKey: r.menuKey } });
  }
  revalidatePath("/", "layout");
}

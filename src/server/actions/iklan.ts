"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireMenu } from "@/server/auth/akses";
import { can } from "@/server/auth/permissions";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import { lupa } from "@/server/inbox-satu";
import { marginIklan } from "@/server/iklan";
import { URUT } from "@/lib/iklan";

const HARI = 86_400_000;
const LAMA: Record<string, number> = { selesai: 7, tunda: 3, abaikan: 30 }; // hari disembunyikan

/** Saran Tindakan: Tandai selesai (7 hari) / Tunda (3 hari) / Abaikan (30 hari). Muncul lagi kalau datanya masih sama. */
export async function aksiSaran(fd: FormData): Promise<void> {
  const ctx = await requireMenu("iklan");
  const key = String(fd.get("key") ?? "").slice(0, 300);
  const aksi = String(fd.get("aksi") ?? "");
  if (!key || !LAMA[aksi]) return;
  const until = new Date(Date.now() + LAMA[aksi] * HARI);
  const status = aksi.toUpperCase();
  await prisma.iklanSaran.upsert({ where: { key }, create: { key, status, userId: ctx.userId, until }, update: { status, userId: ctx.userId, until, at: new Date() } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: `iklan_saran_${aksi}`, entity: "Iklan", entityId: key, after: { judul: String(fd.get("judul") ?? "").slice(0, 200) } });
  revalidatePath("/channel/iklan");
}

/** Margin per kanal (persen) — hanya Owner (Boss/Admin). */
export async function simpanMargin(fd: FormData): Promise<void> {
  const ctx = await requireMenu("iklan");
  if (!ctx.allRoles.some(can.manageReports)) return;
  const before = await marginIklan();
  const margin = { ...before };
  for (const k of URUT) {
    const v = Number(String(fd.get(k) ?? "").replace(",", "."));
    if (v >= 1 && v <= 90) margin[k] = Math.round(v * 10) / 1000;
  }
  await prisma.iklanSetting.upsert({ where: { id: "main" }, create: { data: { margin }, updatedBy: ctx.userId }, update: { data: { margin }, updatedBy: ctx.userId } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "iklan_margin", entity: "Iklan", entityId: "margin", before, after: margin });
  revalidatePath("/channel/iklan");
}

/** Tarik ulang data platform (lewati cache 10 menit). */
export async function perbaruiIklan(): Promise<void> {
  await requireMenu("iklan");
  lupa("iklan:");
  revalidatePath("/channel/iklan");
}

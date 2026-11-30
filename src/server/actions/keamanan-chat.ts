"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireAuth } from "@/server/auth/rbac";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";

/** Boss menandai alert: AMAN (salah deteksi) / DITINDAK, plus catatan. */
export async function tandaiAlert(fd: FormData): Promise<void> {
  const ctx = await requireAuth();
  if (!ctx.allRoles.includes("BOSS")) return;
  const id = String(fd.get("id") ?? "");
  const status = String(fd.get("status") ?? "");
  if (!["AMAN", "DITINDAK", "BARU"].includes(status)) return;
  const catatan = String(fd.get("catatan") ?? "").trim().slice(0, 500) || null;
  await prisma.chatAlert.update({ where: { id }, data: { status, catatan } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "keamanan_chat_status", entity: "ChatAlert", entityId: id, after: { status, catatan } });
  revalidatePath("/admin/keamanan-chat");
}

"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireReports } from "@/server/auth/rbac";

/** Tandai kejadian pegang HP: BENAR (main HP) / BUKAN (kerja / salah deteksi). */
export async function tandaiKejadian(form: FormData): Promise<void> {
  const ctx = await requireReports();
  const id = String(form.get("id") ?? "");
  const status = form.get("status") === "BENAR" ? "BENAR" : "BUKAN";
  const u = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { fullName: true } });
  await prisma.cctvKejadian.update({ where: { id }, data: { status, dicekOleh: u?.fullName ?? ctx.userId } });
  revalidatePath("/admin/cctv");
}

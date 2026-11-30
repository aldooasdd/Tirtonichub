"use server";

import { revalidatePath } from "next/cache";
import { requireAuth, assert } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { putuskan } from "@/server/pos-approval";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import { bolehPutus } from "@/lib/pos-rules";

/** Cadangan WA: setujui / tolak permintaan kasir dari Tirtonichub. */
export async function putuskanKasir(fd: FormData): Promise<void> {
  const ctx = await requireAuth();
  const id = String(fd.get("id") ?? "");
  const status = fd.get("status") === "SETUJU" ? "SETUJU" : "TOLAK";
  const a = await prisma.posApproval.findUnique({ where: { id }, select: { kind: true } });
  assert(!!a && bolehPutus(a.kind, ctx.allRoles));
  await putuskan(id, status, { userId: ctx.userId });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "pos_putus", entity: "PosApproval", entityId: id, after: { status } });
  revalidatePath("/cabang/kontrol-kasir");
}

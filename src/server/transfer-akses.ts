import { notFound } from "next/navigation";
import { assert, requireAuth } from "@/server/auth/rbac";
import { can } from "@/server/auth/permissions";
import { prisma } from "@/server/db";

/** Transfer + izin lihat: tim WMS, Boss/Admin, atau staf cabang asal/tujuan (penerima tidak selalu peran WMS). */
export async function transferBoleh(id: string) {
  const ctx = await requireAuth();
  const t = await prisma.transfer.findUnique({ where: { id }, include: { items: { orderBy: { nama: "asc" } } } });
  if (!t) notFound();
  const wms = ctx.allRoles.some(can.manageWms);
  assert(wms || ctx.branchId === t.dariId || ctx.branchId === t.keId);
  return { ctx, t, wms };
}

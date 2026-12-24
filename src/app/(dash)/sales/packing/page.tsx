import { requireSalesInput } from "@/server/auth/rbac";
import { isSuperRole } from "@/lib/roles";
import { prisma } from "@/server/db";
import { fmtWIB } from "@/lib/datetime";
import { PackingKirim } from "@/components/sales/packing";
import type { Cek } from "@/lib/packing";

export default async function FotoPackingPage() {
  const ctx = await requireSalesInput();
  const rows = await prisma.packingReport.findMany({
    where: isSuperRole(ctx.activeRole) ? {} : { createdById: ctx.userId },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  return <PackingKirim rows={rows.map((r) => ({ id: r.id, at: fmtWIB(r.createdAt), by: r.createdBy, note: r.note, photoKeys: r.photoKeys, cek: (r.cek ?? {}) as Cek }))} />;
}

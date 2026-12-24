import { requireOnlineSales } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { fmtWIB } from "@/lib/datetime";
import { PackingCek } from "@/components/sales/packing";
import type { Cek } from "@/lib/packing";

export default async function CekPackingPage() {
  await requireOnlineSales();
  // ponytail: 60 rekap terakhir tanpa paging/filter tanggal — tambah bila daftar kepanjangan.
  const rows = await prisma.packingReport.findMany({ orderBy: { createdAt: "desc" }, take: 60 });
  return <PackingCek rows={rows.map((r) => ({ id: r.id, at: fmtWIB(r.createdAt), by: r.createdBy, note: r.note, photoKeys: r.photoKeys, cek: (r.cek ?? {}) as Cek }))} />;
}

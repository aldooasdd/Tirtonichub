import { requireStock } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { QcClient } from "@/components/stock/qc-client";
import { tokoGudang } from "@/server/pos-catalog";

export default async function QcPage() {
  await requireStock();
  const [toko, rows] = await Promise.all([tokoGudang(), prisma.rawProduct.findMany({
    where: { status: "QC" },
    orderBy: { createdAt: "asc" },
    include: { createdBy: { select: { fullName: true } } },
  })]);

  return (
    <QcClient
      cabang={toko.map((t) => ({ id: t.id, label: t.label }))}
      items={rows.map((r) => ({
        id: r.id,
        name: r.name,
        brand: r.brand,
        color: r.color,
        size: r.size,
        sku: r.sku,
        qty: r.qty,
        unit: r.unit,
        sellPrice: r.sellPrice,
        supplier: r.supplier,
        notaDate: r.notaDate ? r.notaDate.toISOString().slice(0, 10) : null,
        byName: r.createdBy.fullName,
      }))}
    />
  );
}

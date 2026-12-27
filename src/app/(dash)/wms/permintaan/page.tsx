import Link from "next/link";
import { requireWms } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { tokoGudang } from "@/server/pos-catalog";
import { barangAccurate } from "@/server/pos-catalog";
import { userNames } from "@/server/user-names";
import { DaftarPermintaan, type BarisMinta } from "@/components/wms/permintaan";

const TAB = { DIMINTA: "Menunggu", DIKIRIM: "Dikirim", BELI: "Perlu dibeli", DITERIMA: "Selesai", BATAL: "Batal" } as const;

/** Permintaan barang dari kasir/sales (POS) → tim WMS pilih cabang asal → jadi transfer. */
export default async function PermintaanPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  await requireWms();
  const s = ((await searchParams).s ?? "DIMINTA") as keyof typeof TAB;
  const status = TAB[s] ? s : "DIMINTA";
  const [toko, rows, hitung] = await Promise.all([
    tokoGudang(),
    prisma.permintaanBarang.findMany({ where: { status }, orderBy: [{ createdAt: "asc" }], take: 300 }),
    prisma.permintaanBarang.groupBy({ by: ["status"], _count: true, where: { status: { in: ["DIMINTA", "BELI"] } } }),
  ]);
  const [barang, nama] = await Promise.all([barangAccurate([...new Set(rows.map((r) => r.sku))]), userNames(rows.map((r) => r.dibuatBy))]);
  const cabang = toko.map((t) => ({ id: t.id, label: t.label }));
  const stokDi = (sku: string) => {
    const st = barang.get(sku.toLowerCase())?.stok ?? {};
    return Object.fromEntries(cabang.map((c) => [c.id, st[`Gudang ${c.label}`] ?? 0]));
  };
  const list: BarisMinta[] = rows
    .map((r) => ({ id: r.id, branchId: r.branchId, sku: r.sku, nama: r.nama, qty: r.qty, alasan: r.alasan, pembeli: r.pembeli, pembeliHp: r.pembeliHp, catatan: r.catatan, oleh: nama(r.dibuatBy), at: r.createdAt.toISOString(), transferId: r.transferId, stok: stokDi(r.sku) }))
    .sort((a, b) => Number(b.alasan === "PEMBELI") - Number(a.alasan === "PEMBELI"));
  const n = (k: string) => hitung.find((h) => h.status === k)?._count ?? 0;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-24 font-semibold">Permintaan Barang</h1>
        <p className="text-14 text-muted-foreground">Diminta kasir/sales dari POS. Pilih barang satu cabang, lalu buat transfer dari cabang yang stoknya ada.</p>
      </div>
      <div className="flex flex-wrap gap-1 text-12">
        {Object.entries(TAB).map(([k, v]) => (
          <Link key={k} href={`/wms/permintaan?s=${k}`} className={`rounded-md border px-2 py-1 ${status === k ? "bg-muted font-medium" : ""}`}>
            {v}{(k === "DIMINTA" || k === "BELI") && n(k) ? ` (${n(k)})` : ""}
          </Link>
        ))}
      </div>
      <DaftarPermintaan list={list} cabang={cabang} status={status} />
    </div>
  );
}

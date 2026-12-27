import { requireWms } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { tokoGudang } from "@/server/pos-catalog";
import { TransferBaru } from "@/components/wms/transfer";

/** ?dari=&ke=&minta=id,id → isi otomatis dari Permintaan Barang. */
export default async function TransferBaruPage({ searchParams }: { searchParams: Promise<{ dari?: string; ke?: string; minta?: string }> }) {
  await requireWms();
  const sp = await searchParams;
  const toko = (await tokoGudang()).filter((t) => t.keys.length);
  const ids = (sp.minta ?? "").split(",").filter(Boolean).slice(0, 100);
  const minta = ids.length ? await prisma.permintaanBarang.findMany({ where: { id: { in: ids }, status: "DIMINTA", transferId: null } }) : [];
  const ke = minta[0]?.branchId ?? sp.ke;
  const awal = { dari: sp.dari, ke, mintaIds: minta.filter((m) => m.branchId === ke).map((m) => m.id), items: minta.filter((m) => m.branchId === ke).map((m) => ({ sku: m.sku, nama: m.nama, qty: m.qty })) };
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-24 font-semibold">Transfer Baru</h1>
        <p className="text-14 text-muted-foreground">Scan barcode atau sapu RFID barang yang dikirim. Tiap tag RFID dihitung sekali.{awal.items.length ? ` Berisi ${awal.items.length} permintaan barang — scan barangnya untuk memastikan.` : ""}</p>
      </div>
      {toko.length < 2 ? <p className="text-14 text-warning">Butuh minimal 2 cabang yang punya gudang marketplace (atur di Tirtonic POS → Per cabang).</p> : <TransferBaru cabang={toko.map((t) => ({ id: t.id, label: t.label }))} awal={awal} />}
    </div>
  );
}

import { requireWms } from "@/server/auth/rbac";
import { tokoGudang } from "@/server/pos-catalog";
import { TransferBaru } from "@/components/wms/transfer";

export default async function TransferBaruPage() {
  await requireWms();
  const toko = (await tokoGudang()).filter((t) => t.keys.length);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-24 font-semibold">Transfer Baru</h1>
        <p className="text-14 text-muted-foreground">Scan barcode atau sapu RFID barang yang dikirim. Tiap tag RFID dihitung sekali.</p>
      </div>
      {toko.length < 2 ? <p className="text-14 text-warning">Butuh minimal 2 cabang yang punya gudang marketplace (atur di Tirtonic POS → Per cabang).</p> : <TransferBaru cabang={toko.map((t) => ({ id: t.id, label: t.label }))} />}
    </div>
  );
}

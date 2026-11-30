import { notFound } from "next/navigation";
import { requireWms } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { tokoGudang } from "@/server/pos-catalog";
import { userNames } from "@/server/user-names";
import { AksiDraft, TerimaTransfer } from "@/components/wms/transfer";
import { CetakButton } from "@/components/wms/cetak";
import { STATUS_TRF } from "@/lib/wms";

const wib = (d: Date | null) => (d ? d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }) : "-");

/** Detail transfer = surat jalan (bisa dicetak) + form terima di cabang tujuan. */
export default async function TransferDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireWms();
  const { id } = await params;
  const t = await prisma.transfer.findUnique({ where: { id }, include: { items: { orderBy: { nama: "asc" } } } });
  if (!t) notFound();
  const [toko, nama] = await Promise.all([tokoGudang(), userNames([t.dibuatBy, t.dikirimBy, t.diterimaBy])]);
  const cab = (b: string) => toko.find((x) => x.id === b)?.label ?? "?";
  const st = STATUS_TRF[t.status];
  const selesai = t.status === "DITERIMA" || t.status === "SELISIH";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-24 font-semibold">Surat Jalan {t.no}</h1>
        <span className={`rounded px-2 py-0.5 text-12 ${st?.cls}`}>{st?.label ?? t.status}</span>
        <CetakButton />
      </div>
      <div className="grid gap-1 text-14 sm:grid-cols-2">
        <p><span className="text-muted-foreground">Dari:</span> <b>{cab(t.dariId)}</b></p>
        <p><span className="text-muted-foreground">Ke:</span> <b>{cab(t.keId)}</b></p>
        <p><span className="text-muted-foreground">Dikirim:</span> {wib(t.dikirimAt)} · {nama(t.dikirimBy)}</p>
        <p><span className="text-muted-foreground">Diterima:</span> {wib(t.diterimaAt)} · {nama(t.diterimaBy)}</p>
        {t.catatan && <p className="sm:col-span-2"><span className="text-muted-foreground">Catatan:</span> {t.catatan}</p>}
      </div>
      <table className="w-full rounded-lg border bg-card text-14">
        <thead><tr className="border-b text-left text-muted-foreground"><th className="p-3 font-normal">#</th><th className="p-3 font-normal">Barang</th><th className="p-3 font-normal">SKU</th><th className="p-3 text-right font-normal">Kirim</th><th className="p-3 text-right font-normal">Terima</th></tr></thead>
        <tbody>
          {t.items.map((i, n) => (
            <tr key={i.id} className={`border-b last:border-b-0 ${selesai && i.qtyTerima !== i.qtyKirim ? "bg-destructive/10" : ""}`}>
              <td className="p-3">{n + 1}</td><td className="p-3">{i.nama}</td><td className="p-3 text-12">{i.sku}</td>
              <td className="p-3 text-right tabular-nums">{i.qtyKirim}</td><td className="p-3 text-right tabular-nums">{i.qtyTerima ?? "-"}</td>
            </tr>
          ))}
          <tr className="font-semibold"><td className="p-3" colSpan={3}>Total</td><td className="p-3 text-right">{t.items.reduce((n, i) => n + i.qtyKirim, 0)}</td><td className="p-3 text-right">{selesai ? t.items.reduce((n, i) => n + (i.qtyTerima ?? 0), 0) : "-"}</td></tr>
        </tbody>
      </table>
      <div className="hidden grid-cols-3 gap-8 pt-12 text-center text-14 print:grid">
        <p>Pengirim<br /><br /><br />(________________)</p><p>Kurir<br /><br /><br />(________________)</p><p>Penerima<br /><br /><br />(________________)</p>
      </div>
      {t.status === "DRAFT" && <AksiDraft id={t.id} />}
      {t.status === "DIKIRIM" && <TerimaTransfer id={t.id} items={t.items.map((i) => ({ id: i.id, sku: i.sku, nama: i.nama, qtyKirim: i.qtyKirim }))} />}
    </div>
  );
}

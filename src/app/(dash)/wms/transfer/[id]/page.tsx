import Link from "next/link";
import { tokoGudang } from "@/server/pos-catalog";
import { userNames } from "@/server/user-names";
import { transferBoleh } from "@/server/transfer-akses";
import { fileUrl } from "@/server/storage";
import { AksiDraft, TerimaTransfer, TombolTahu, UlangAccurate } from "@/components/wms/transfer";
import { CetakButton } from "@/components/wms/cetak";
import { STATUS_TRF } from "@/lib/wms";

const wib = (d: Date | string | null) => (d ? new Date(d).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }) : "-");
type Dibuka = { dus: number; by: string; at: string; foto: string };

/** Detail transfer = surat jalan (bisa dicetak) + label QR dus + buka dus + terima + Mengetahui kepala cabang. */
export default async function TransferDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ctx, t, wms } = await transferBoleh(id);
  const dibuka = ((t.dibuka as Dibuka[] | null) ?? []).sort((a, b) => a.dus - b.dus);
  const [toko, nama, foto] = await Promise.all([
    tokoGudang(),
    userNames([t.dibuatBy, t.dikirimBy, t.diterimaBy, t.tahuAsalBy, t.tahuKeBy, ...dibuka.map((d) => d.by)]),
    Promise.all(dibuka.map((d) => fileUrl(d.foto))),
  ]);
  const cab = (b: string) => toko.find((x) => x.id === b)?.label ?? "?";
  const st = STATUS_TRF[t.status];
  const selesai = t.status === "DITERIMA" || t.status === "SELISIH";
  const pengganti = ctx.allRoles.some((r) => r === "BOSS" || r === "ADMIN");
  const kepalaDi = (b: string) => ctx.allRoles.includes("HEAD_BRANCH") && ctx.branchId === b;
  const bisaTahu = (t.dikirimAt && !t.tahuAsalAt && (kepalaDi(t.dariId) || pengganti)) || (t.diterimaAt && !t.tahuKeAt && (kepalaDi(t.keId) || pengganti));
  const bisaTerima = t.status === "DIKIRIM" && (wms || ctx.branchId === t.keId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-24 font-semibold">Surat Jalan {t.no}</h1>
        <span className={`rounded px-2 py-0.5 text-12 ${st?.cls}`}>{st?.label ?? t.status}</span>
        <CetakButton />
        {t.status !== "DRAFT" && t.status !== "BATAL" && <Link href={`/wms/transfer/${t.id}/label`} className="h-9 rounded-md border px-3 py-1.5 text-14 print:hidden">Cetak label QR dus</Link>}
      </div>
      <div className="grid gap-1 text-14 sm:grid-cols-2">
        <p><span className="text-muted-foreground">Dari:</span> <b>{cab(t.dariId)}</b></p>
        <p><span className="text-muted-foreground">Ke:</span> <b>{cab(t.keId)}</b></p>
        <p><span className="text-muted-foreground">Dikirim:</span> {wib(t.dikirimAt)} · {nama(t.dikirimBy)}</p>
        <p><span className="text-muted-foreground">Diterima:</span> {wib(t.diterimaAt)} · {nama(t.diterimaBy)}</p>
        <p><span className="text-muted-foreground">Dus:</span> {t.dus}{t.kurir ? ` · dibawa ${t.kurir}` : ""}{t.ongkir ? ` · ongkir Rp${t.ongkir.toLocaleString("id-ID")}` : ""}</p>
        <p><span className="text-muted-foreground">Accurate:</span> {t.accOut ?? "-"}{t.accIn ? ` → ${t.accIn}` : ""}</p>
        <p><span className="text-muted-foreground">Kepala {cab(t.dariId)}:</span> {t.tahuAsalAt ? `mengetahui ${wib(t.tahuAsalAt)} · ${nama(t.tahuAsalBy)}` : t.dikirimAt ? "belum" : "-"}</p>
        <p><span className="text-muted-foreground">Kepala {cab(t.keId)}:</span> {t.tahuKeAt ? `mengetahui ${wib(t.tahuKeAt)} · ${nama(t.tahuKeBy)}` : t.diterimaAt ? "belum" : "-"}</p>
        {t.catatan && <p className="sm:col-span-2"><span className="text-muted-foreground">Catatan:</span> {t.catatan}</p>}
      </div>
      {t.accError && (
        <p className="flex flex-wrap items-center gap-2 rounded-md border border-destructive bg-destructive/10 p-3 text-14 print:hidden">
          <span>Belum tercatat di Accurate — {t.accError}</span>{wms && <UlangAccurate id={t.id} />}
        </p>
      )}
      {bisaTahu && <TombolTahu id={t.id} />}
      <table className="w-full rounded-lg border bg-card text-14">
        <thead><tr className="border-b text-left text-muted-foreground"><th className="p-3 font-normal">#</th><th className="p-3 font-normal">Barang</th><th className="p-3 font-normal">SKU</th><th className="p-3 text-right font-normal">Kirim</th><th className="p-3 text-right font-normal">Terima</th></tr></thead>
        <tbody>
          {t.items.map((i, n) => (
            <tr key={i.id} className={`border-b last:border-b-0 ${selesai && i.qtyTerima !== i.qtyKirim ? "bg-destructive/10" : ""}`}>
              <td className="p-3">{n + 1}</td><td className="p-3">{i.nama}{i.epcs.length > 0 && <span className="block text-12 text-muted-foreground">{i.epcs.length} tag RFID</span>}</td><td className="p-3 text-12">{i.sku}</td>
              <td className="p-3 text-right tabular-nums">{i.qtyKirim}</td><td className="p-3 text-right tabular-nums">{i.qtyTerima ?? "-"}</td>
            </tr>
          ))}
          <tr className="font-semibold"><td className="p-3" colSpan={3}>Total</td><td className="p-3 text-right">{t.items.reduce((n, i) => n + i.qtyKirim, 0)}</td><td className="p-3 text-right">{selesai ? t.items.reduce((n, i) => n + (i.qtyTerima ?? 0), 0) : "-"}</td></tr>
        </tbody>
      </table>
      {dibuka.length > 0 && (
        <div className="space-y-2 print:hidden">
          <p className="font-semibold">Dus dibuka</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {dibuka.map((d, k) => (
              <a key={d.dus} href={foto[k]} target="_blank" rel="noreferrer" className="rounded-lg border bg-card p-2 text-12">
                {/* eslint-disable-next-line @next/next/no-img-element -- foto bukti, lewat /api/file */}
                <img src={foto[k]} alt={`Dus ${d.dus} sebelum dibuka`} className="aspect-square w-full rounded-md object-cover" />
                <span className="mt-1 block">Dus {d.dus} · {nama(d.by)}</span><span className="text-muted-foreground">{wib(d.at)}</span>
              </a>
            ))}
          </div>
          {t.status === "DIKIRIM" && dibuka.length < t.dus && <p className="text-12 text-warning">{t.dus - dibuka.length} dus belum di-scan QR-nya.</p>}
        </div>
      )}
      <div className="hidden grid-cols-3 gap-8 pt-12 text-center text-14 print:grid">
        <p>Pengirim<br /><br /><br />(________________)</p><p>Kurir<br /><br /><br />(________________)</p><p>Penerima<br /><br /><br />(________________)</p>
      </div>
      {t.status === "DRAFT" && wms && <AksiDraft id={t.id} />}
      {bisaTerima && <TerimaTransfer id={t.id} items={t.items.map((i) => ({ id: i.id, sku: i.sku, nama: i.nama, qtyKirim: i.qtyKirim }))} />}
    </div>
  );
}

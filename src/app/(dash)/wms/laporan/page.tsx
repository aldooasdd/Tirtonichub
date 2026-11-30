import { requireWms } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { katalogWms } from "@/server/wms";
import { JENIS } from "@/server/stok-gerak";
import { hariLalu } from "@/lib/wms";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const rp = (n: number) => `Rp${Math.round(n).toLocaleString("id-ID")}`;
const tgl = (d: Date | null | undefined) => (d ? d.toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium" }) : "-");
type Item = { sku: string | null; qty: number };

/** Laporan WMS: gerak stok, transfer, opname (penyusutan), stok mati & umur stok. */
export default async function LaporanWms({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireWms();
  const sp = await searchParams;
  const from = sp.from && ISO.test(sp.from) ? sp.from : hariLalu(30);
  const to = sp.to && ISO.test(sp.to) ? sp.to : hariLalu(0);
  const at = { gte: new Date(`${from}T00:00:00+07:00`), lte: new Date(`${to}T23:59:59+07:00`) };
  const mati = new Date(`${hariLalu(90)}T00:00:00+07:00`);

  const [{ toko, items }, gerak, transfer, opname, jualOnline, jualPos, masuk] = await Promise.all([
    katalogWms(),
    prisma.stokGerak.groupBy({ by: ["branchId", "jenis"], where: { at }, _sum: { qty: true }, _count: { _all: true } }),
    prisma.transfer.findMany({ where: { createdAt: at, status: { not: "BATAL" } }, include: { items: { select: { qtyKirim: true, qtyTerima: true } } } }),
    prisma.opname.findMany({ where: { disetujuiAt: at, status: "DISETUJUI" }, include: { items: { select: { sistem: true, fisik: true, harga: true, dihitung: true } } } }),
    prisma.marketplaceOrder.findMany({ where: { orderedAt: { gte: mati }, status: { notIn: ["CANCELLED", "CANCEL", "IN_CANCEL", "UNPAID"] } }, select: { items: true, orderedAt: true } }),
    prisma.stokGerak.groupBy({ by: ["sku"], where: { jenis: "JUAL_POS", at: { gte: mati } }, _max: { at: true } }),
    prisma.stokGerak.groupBy({ by: ["sku"], where: { jenis: { in: ["TERIMA", "TRANSFER_MASUK"] } }, _max: { at: true } }),
  ]);
  const cab = new Map(toko.map((t) => [t.id, t.label]));

  // Gerak per jenis × cabang
  const jenisAda = Object.keys(JENIS).filter((j) => gerak.some((g) => g.jenis === j));
  const sel = (b: string, j: string) => gerak.find((g) => g.branchId === b && g.jenis === j);

  // Transfer
  const lead = transfer.filter((t) => t.dikirimAt && t.diterimaAt).map((t) => (t.diterimaAt!.getTime() - t.dikirimAt!.getTime()) / 3600_000);
  const selisihTrf = transfer.filter((t) => t.status === "SELISIH");
  const hilangTrf = transfer.flatMap((t) => t.items).reduce((n, i) => n + (i.qtyTerima != null ? i.qtyKirim - i.qtyTerima : 0), 0);

  // Opname: penyusutan (nilai selisih)
  const nilaiOpn = opname.map((o) => ({ ...o, nilai: o.items.reduce((n, i) => n + (o.cakupan === "SEMUA" || i.dihitung ? (i.fisik - i.sistem) * i.harga : 0), 0) }));

  // Stok mati: stok > 0 tapi tak terjual (online/kasir) 90 hari. Umur = sejak barang terakhir masuk (data WMS).
  const peta = new Map(
    (await prisma.marketplaceItem.findMany({ where: { localSku: { not: null }, sku: { not: null } }, select: { sku: true, localSku: true } })).map((m) => [m.sku!.toLowerCase(), m.localSku!.toLowerCase()]),
  );
  const terjual = new Map<string, Date>();
  for (const o of jualOnline)
    for (const i of o.items as Item[]) {
      if (!i.sku) continue;
      const k = peta.get(i.sku.toLowerCase()) ?? i.sku.toLowerCase();
      if (!terjual.has(k) || terjual.get(k)! < o.orderedAt) terjual.set(k, o.orderedAt);
    }
  for (const p of jualPos) if (p._max.at) terjual.set(p.sku.toLowerCase(), p._max.at);
  const lastIn = new Map(masuk.map((m) => [m.sku.toLowerCase(), m._max.at]));
  const stokMati = items
    .map((i) => ({ i, stok: i.stocks.filter((s) => s.branchId).reduce((n, s) => n + s.stock, 0) }))
    .filter((x) => x.stok > 0 && !terjual.has(x.i.key))
    .map((x) => ({ ...x, nilai: x.stok * x.i.price }))
    .sort((a, b) => b.nilai - a.nilai);

  const box = "rounded-lg border bg-card p-4";
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-24 font-semibold">Laporan WMS</h1>
          <p className="text-14 text-muted-foreground">Gerak stok, transfer, opname, dan stok mati. Data mulai tercatat sejak WMS dipakai.</p>
        </div>
        <form className="flex items-center gap-2 text-14">
          <input type="date" name="from" defaultValue={from} className="h-9 rounded-md border bg-background px-2" aria-label="Dari" />
          <input type="date" name="to" defaultValue={to} className="h-9 rounded-md border bg-background px-2" aria-label="Sampai" />
          <button className="h-9 rounded-md bg-primary px-3 text-primary-foreground">Lihat</button>
        </form>
      </div>

      <section className={box}>
        <h2 className="mb-2 font-semibold">Gerak stok per cabang (pcs)</h2>
        {!jenisAda.length ? <p className="text-14 text-muted-foreground">Belum ada gerak di periode ini.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-14">
              <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2 font-normal">Cabang</th>{jenisAda.map((j) => <th key={j} className="p-2 text-right font-normal">{JENIS[j]}</th>)}</tr></thead>
              <tbody>
                {toko.map((t) => (
                  <tr key={t.id} className="border-b last:border-b-0">
                    <td className="p-2">{t.label}</td>
                    {jenisAda.map((j) => { const g = sel(t.id, j); const q = g?._sum.qty ?? 0; return <td key={j} className={`p-2 text-right tabular-nums ${q < 0 ? "text-destructive" : q > 0 ? "text-emerald-600" : "text-muted-foreground"}`}>{g ? (q > 0 ? `+${q}` : q) : "-"}</td>; })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={`${box} grid gap-3 text-14 sm:grid-cols-4`}>
        <h2 className="font-semibold sm:col-span-4">Transfer cabang</h2>
        <div><p className="text-12 text-muted-foreground">Transfer</p><p className="text-20 font-semibold">{transfer.length}</p></div>
        <div><p className="text-12 text-muted-foreground">Rata-rata sampai</p><p className="text-20 font-semibold">{lead.length ? `${(lead.reduce((a, b) => a + b, 0) / lead.length).toFixed(1)} jam` : "-"}</p></div>
        <div><p className="text-12 text-muted-foreground">Dalam perjalanan</p><p className="text-20 font-semibold">{transfer.filter((t) => t.status === "DIKIRIM").length}</p></div>
        <div><p className="text-12 text-muted-foreground">Selisih</p><p className={`text-20 font-semibold ${selisihTrf.length ? "text-destructive" : ""}`}>{selisihTrf.length} transfer · {hilangTrf} pcs</p></div>
      </section>

      <section className={box}>
        <h2 className="mb-2 font-semibold">Opname disetujui (penyusutan)</h2>
        {!nilaiOpn.length ? <p className="text-14 text-muted-foreground">Belum ada opname disetujui di periode ini.</p> : (
          <table className="w-full text-14">
            <tbody>
              {nilaiOpn.map((o) => (
                <tr key={o.id} className="border-b last:border-b-0">
                  <td className="p-2"><a href={`/wms/opname/${o.id}`} className="hover:underline">{o.no}</a></td>
                  <td className="p-2">{cab.get(o.branchId)}</td>
                  <td className="p-2 text-muted-foreground">{tgl(o.disetujuiAt)}</td>
                  <td className={`p-2 text-right font-semibold tabular-nums ${o.nilai < 0 ? "text-destructive" : "text-emerald-600"}`}>{o.nilai < 0 ? "−" : "+"}{rp(Math.abs(o.nilai))}</td>
                </tr>
              ))}
              <tr className="font-semibold"><td className="p-2" colSpan={3}>Total</td><td className="p-2 text-right">{rp(nilaiOpn.reduce((n, o) => n + o.nilai, 0))}</td></tr>
            </tbody>
          </table>
        )}
      </section>

      <section className={box}>
        <h2 className="font-semibold">Stok mati (tidak terjual 90 hari)</h2>
        <p className="mb-2 text-12 text-muted-foreground">{stokMati.length} SKU · nilai jual {rp(stokMati.reduce((n, x) => n + x.nilai, 0))}. Terakhir masuk dari data WMS (Barang Masuk / Transfer masuk).</p>
        <div className="max-h-[32rem] overflow-auto">
          <table className="w-full text-14">
            <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2 font-normal">Barang</th><th className="p-2 text-right font-normal">Stok</th><th className="p-2 text-right font-normal">Nilai</th><th className="p-2 font-normal">Terakhir masuk</th></tr></thead>
            <tbody>
              {stokMati.slice(0, 200).map(({ i, stok, nilai }) => (
                <tr key={i.key} className="border-b last:border-b-0">
                  <td className="p-2">{i.name}{i.variant ? ` · ${i.variant}` : ""}<span className="block text-12 text-muted-foreground">{i.sku}</span></td>
                  <td className="p-2 text-right tabular-nums">{stok}</td>
                  <td className="p-2 text-right tabular-nums">{rp(nilai)}</td>
                  <td className="p-2 text-12">{tgl(lastIn.get(i.key))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

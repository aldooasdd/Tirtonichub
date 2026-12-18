import Link from "next/link";
import { requireFinance } from "@/server/auth/rbac";
import { awalWib, ringkas, transaksi, type Trx } from "@/server/penjualan-bersih";
import { BulananChart } from "@/components/finance/bulanan-chart";
import { fmtWIB } from "@/lib/datetime";

const rp = (n: number) => "Rp " + new Intl.NumberFormat("id-ID").format(Math.round(n));
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const WARNA: Record<Trx["status"], string> = { Cair: "text-success", Estimasi: "text-amber-600", "Belum cair": "text-muted-foreground" };
const MAKS = 500;
const bulanIni = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);

/** Monthly Sales: penjualan bersih (kotor − potongan marketplace/EDC/Midtrans) per bulan transaksi, lacak per transaksi. */
export default async function MonthlySalesPage({ searchParams }: { searchParams: Promise<{ bulan?: string; status?: string }> }) {
  await requireFinance();
  const sp = await searchParams;
  const bulan = sp.bulan && /^\d{4}-\d{2}$/.test(sp.bulan) ? sp.bulan : bulanIni();
  const y = Number(bulan.slice(0, 4)), m = Number(bulan.slice(5)) - 1;

  // 6 bulan sampai bulan terpilih: satu tarikan, dibagi per bulan.
  const semua = await transaksi(awalWib(y, m - 5), awalWib(y, m + 1));
  const grafik = Array.from({ length: 6 }, (_, i) => {
    const a = awalWib(y, m - 5 + i), b = awalWib(y, m - 4 + i);
    const r = semua.filter((t) => t.tgl >= a && t.tgl < b);
    const d = new Date(a.getTime() + 7 * 3600_000);
    return { label: `${BULAN[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`, kotor: r.reduce((n, t) => n + t.kotor, 0), bersih: r.reduce((n, t) => n + t.bersih, 0), estimasi: r.some((t) => t.status !== "Cair") };
  });
  const rows = semua.filter((t) => t.tgl >= awalWib(y, m));
  const sum = ringkas(rows);
  const tot = sum.reduce((a, s) => ({ kotor: a.kotor + s.kotor, potongan: a.potongan + s.potongan, bersih: a.bersih + s.bersih }), { kotor: 0, potongan: 0, bersih: 0 });
  const filter = sp.status === "estimasi" ? rows.filter((r) => r.status !== "Cair") : rows;
  const final = !rows.some((r) => r.status !== "Cair");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-24 font-semibold">Monthly Sales</h1>
          <p className="text-14 text-muted-foreground">Penjualan bersih setelah potongan marketplace, EDC & Midtrans, per bulan transaksi. Status bulan: <b className={final ? "text-success" : "text-amber-600"}>{final ? "Final" : "Estimasi"}</b></p>
        </div>
        <form method="get" className="flex items-end gap-2">
          <input type="month" name="bulan" defaultValue={bulan} className="h-9 rounded-md border bg-card px-2 text-14" />
          <button type="submit" className="h-9 rounded-md border bg-card px-3 text-14 font-medium">Terapkan</button>
          <a href={`/api/finance/bulanan?bulan=${bulan}`} className="inline-flex h-9 items-center rounded-md border bg-card px-3 text-14 font-medium">Unduh Excel (CSV)</a>
        </form>
      </div>

      <BulananChart data={grafik} />

      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-14">
          <thead><tr className="border-b text-left text-muted-foreground">{["Channel", "Transaksi", "Kotor", "Potongan", "Bersih", "Belum final"].map((h, i) => <th key={h} className={`p-3 font-normal ${i > 0 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
          <tbody className="[&>tr]:border-b">
            {sum.map((s) => (
              <tr key={s.channel}>
                <td className="p-3">{s.channel}</td>
                <td className="p-3 text-right tabular-nums">{s.n}</td>
                <td className="p-3 text-right tabular-nums">{rp(s.kotor)}</td>
                <td className="p-3 text-right tabular-nums text-destructive">−{rp(s.potongan)}</td>
                <td className="p-3 text-right font-semibold tabular-nums">{rp(s.bersih)}</td>
                <td className="p-3 text-right tabular-nums text-muted-foreground">{s.estimasi || "—"}</td>
              </tr>
            ))}
            <tr className="font-semibold"><td className="p-3">Total</td><td /><td className="p-3 text-right tabular-nums">{rp(tot.kotor)}</td><td className="p-3 text-right tabular-nums text-destructive">−{rp(tot.potongan)}</td><td className="p-3 text-right tabular-nums">{rp(tot.bersih)}</td><td /></tr>
          </tbody>
        </table>
      </div>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-16 font-semibold">Lacak per transaksi</h2>
          <div className="flex gap-2 text-14">
            <Link href={`?bulan=${bulan}`} className={`rounded-md border px-3 py-1 ${sp.status !== "estimasi" ? "bg-muted font-medium" : ""}`}>Semua</Link>
            <Link href={`?bulan=${bulan}&status=estimasi`} className={`rounded-md border px-3 py-1 ${sp.status === "estimasi" ? "bg-muted font-medium" : ""}`}>Belum final</Link>
          </div>
        </div>
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-14">
            <thead><tr className="border-b text-left text-muted-foreground">{["Tanggal", "Ref", "Channel", "Metode", "Kotor", "Potongan", "Bersih", "Status"].map((h) => <th key={h} className="p-3 font-normal">{h}</th>)}</tr></thead>
            <tbody className="[&>tr]:border-b [&>tr:last-child]:border-b-0">
              {filter.slice(0, MAKS).map((r) => (
                <tr key={r.channel + r.ref} className="align-top">
                  <td className="whitespace-nowrap p-3">{fmtWIB(r.tgl)}</td>
                  <td className="p-3 font-mono text-12">{r.ref}</td>
                  <td className="p-3">{r.channel}</td>
                  <td className="p-3 text-12">{r.metode}</td>
                  <td className="p-3 tabular-nums">{rp(r.kotor)}</td>
                  <td className="p-3 text-12">
                    {r.potongan.map((p) => <div key={p.jenis} className="whitespace-nowrap">{p.jenis}: <span className={`tabular-nums ${p.amount < 0 ? "text-success" : "text-destructive"}`}>{p.amount < 0 ? "+" : "−"}{rp(Math.abs(p.amount))}</span></div>)}
                    {!r.potongan.length && "—"}
                  </td>
                  <td className="p-3 font-semibold tabular-nums">{rp(r.bersih)}</td>
                  <td className={`p-3 ${WARNA[r.status]}`}>{r.status}</td>
                </tr>
              ))}
              {!filter.length && <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">Tidak ada transaksi.</td></tr>}
            </tbody>
          </table>
        </div>
        {filter.length > MAKS && <p className="text-12 text-muted-foreground">Menampilkan {MAKS} dari {filter.length} transaksi. Semua ada di Unduh Excel.</p>}
        <p className="text-12 text-muted-foreground">Estimasi: EDC pakai tarif kartu bank lain, QRIS 0,7% (ubah di Jurnal Otomatis), marketplace belum cair pakai rata-rata potongan 90 hari, web pakai tarif publik Midtrans. Angka final EDC menyusul dari mutasi rekening.</p>
      </section>
    </div>
  );
}

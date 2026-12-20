import Link from "next/link";
import { requireFinance } from "@/server/auth/rbac";
import { awalWib, ringkas, transaksi, type Trx } from "@/server/penjualan-bersih";
import { BulananChart } from "@/components/finance/bulanan-chart";
import { fmtWIB } from "@/lib/datetime";
import { SubmitButton } from "@/components/ui/submit-button";

const rp = (n: number) => "Rp " + new Intl.NumberFormat("id-ID").format(Math.round(n));
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const WARNA: Record<Trx["status"], string> = { Cair: "bg-success", Estimasi: "bg-amber-500", "Belum cair": "bg-muted-foreground" };
const MAKS = 500;
const sekarang = () => Date.now();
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
  // Bulan berjalan dibanding periode yang sama bulan lalu (tgl 1 s/d hari ini), bukan sebulan penuh.
  const awal = awalWib(y, m), batas = Math.min(sekarang(), awalWib(y, m + 1).getTime()) - awal.getTime();
  const awalLalu = awalWib(y, m - 1);
  const lalu = semua.filter((t) => t.tgl >= awalLalu && t.tgl.getTime() < Math.min(awalLalu.getTime() + batas, awal.getTime()));
  const penuh = batas >= awalWib(y, m + 1).getTime() - awal.getTime();
  const sebut = `${penuh ? "" : "periode sama "}${grafik[4].label}`;
  const beda = (now: number, f: (t: (typeof semua)[number]) => number) => {
    const old = lalu.reduce((n, t) => n + f(t), 0);
    return old ? `${now >= old ? "+" : "−"}${Math.abs(Math.round(((now - old) / old) * 100))}% vs ${sebut}` : "";
  };
  const stat = [
    { label: "Bersih", v: tot.bersih, sub: beda(tot.bersih, (t) => t.bersih), utama: true },
    { label: "Kotor", v: tot.kotor, sub: beda(tot.kotor, (t) => t.kotor) },
    { label: "Potongan", v: tot.potongan, sub: tot.kotor ? `${((tot.potongan / tot.kotor) * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })}% dari kotor` : "" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-24 font-semibold">Monthly Sales</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-14 text-muted-foreground">
            Bersih setelah biaya marketplace, EDC & Midtrans, per bulan transaksi
            <span className="inline-flex items-center gap-1.5 text-foreground"><span className={`h-1.5 w-1.5 rounded-full ${final ? "bg-success" : "bg-amber-500"}`} />{final ? "Final" : "Masih estimasi"}</span>
          </p>
        </div>
        <form method="get" className="flex flex-wrap items-end gap-2">
          <input type="month" name="bulan" defaultValue={bulan} className="h-9 rounded-lg border bg-card px-2 text-14" />
          <SubmitButton polos type="submit" className="h-9 rounded-lg border bg-card px-3 text-14 font-medium transition-colors hover:bg-muted">Terapkan</SubmitButton>
          <a href={`/api/finance/bulanan?bulan=${bulan}`} className="inline-flex h-9 items-center rounded-lg border bg-card px-3 text-14 font-medium transition-colors hover:bg-muted">Unduh CSV</a>
        </form>
      </div>

      <div className="grid gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-[1.4fr_1fr_1fr]">
        {stat.map((s) => (
          <div key={s.label} className="bg-card p-5">
            <p className="text-12 text-muted-foreground">{s.label}</p>
            <p className={`mt-1 tabular-nums ${s.utama ? "text-32 font-semibold" : "text-24 font-medium"}`}>{s.label === "Potongan" ? "−" : ""}{rp(s.v)}</p>
            {s.sub && <p className="mt-1 text-12 tabular-nums text-muted-foreground">{s.sub}</p>}
          </div>
        ))}
      </div>

      <BulananChart data={grafik} />

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-14">
          <thead><tr className="border-b text-left text-12 text-muted-foreground">{["Channel", "Transaksi", "Kotor", "Potongan", "Bersih", "Belum final"].map((h, i) => <th key={h} className={`p-3 font-normal ${i > 0 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
          <tbody className="[&>tr]:border-b">
            {sum.map((s) => (
              <tr key={s.channel}>
                <td className="p-3">{s.channel}</td>
                <td className="p-3 text-right tabular-nums">{s.n}</td>
                <td className="p-3 text-right tabular-nums">{rp(s.kotor)}</td>
                <td className="p-3 text-right tabular-nums text-muted-foreground">−{rp(s.potongan)}</td>
                <td className="p-3 text-right font-medium tabular-nums">{rp(s.bersih)}</td>
                <td className="p-3 text-right tabular-nums text-muted-foreground">{s.estimasi || "—"}</td>
              </tr>
            ))}
            <tr className="font-medium"><td className="p-3">Total</td><td /><td className="p-3 text-right tabular-nums">{rp(tot.kotor)}</td><td className="p-3 text-right tabular-nums text-muted-foreground">−{rp(tot.potongan)}</td><td className="p-3 text-right tabular-nums">{rp(tot.bersih)}</td><td /></tr>
          </tbody>
        </table>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-16 font-medium">Lacak per transaksi <span className="text-14 font-normal tabular-nums text-muted-foreground">{filter.length}</span></h2>
          <div className="inline-flex rounded-xl bg-muted p-[3px] text-12">
            <Link href={`?bulan=${bulan}`} className={`rounded-lg px-3 py-1 font-medium transition-colors ${sp.status !== "estimasi" ? "bg-background shadow-sm" : "text-muted-foreground"}`}>Semua</Link>
            <Link href={`?bulan=${bulan}&status=estimasi`} className={`rounded-lg px-3 py-1 font-medium transition-colors ${sp.status === "estimasi" ? "bg-background shadow-sm" : "text-muted-foreground"}`}>Belum final</Link>
          </div>
        </div>
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full text-14">
            <thead><tr className="border-b text-left text-12 text-muted-foreground">{["Tanggal", "Ref", "Channel", "Metode", "Kotor", "Potongan", "Bersih", "Status"].map((h, i) => <th key={h} className={`p-3 font-normal ${i === 4 || i === 6 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
            <tbody className="[&>tr]:border-b [&>tr:last-child]:border-b-0">
              {filter.slice(0, MAKS).map((r) => (
                <tr key={r.channel + r.ref} className="align-top">
                  <td className="whitespace-nowrap p-3 tabular-nums">{fmtWIB(r.tgl)}</td>
                  <td className="p-3 font-mono text-12">{r.ref}</td>
                  <td className="p-3">{r.channel}</td>
                  <td className="p-3 text-12 text-muted-foreground">{r.metode}</td>
                  <td className="whitespace-nowrap p-3 text-right tabular-nums">{rp(r.kotor)}</td>
                  <td className="p-3 text-12 text-muted-foreground">
                    {r.potongan.map((p) => <div key={p.jenis} className="whitespace-nowrap">{p.jenis}: <span className={`tabular-nums ${p.amount < 0 ? "text-success" : "text-foreground"}`}>{p.amount < 0 ? "+" : "−"}{rp(Math.abs(p.amount))}</span></div>)}
                    {!r.potongan.length && "—"}
                  </td>
                  <td className="whitespace-nowrap p-3 text-right font-medium tabular-nums">{rp(r.bersih)}</td>
                  <td className="whitespace-nowrap p-3 text-12"><span className="inline-flex items-center gap-1.5"><span className={`h-1.5 w-1.5 rounded-full ${WARNA[r.status]}`} />{r.status}</span></td>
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

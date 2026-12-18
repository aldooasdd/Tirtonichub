import { requireFinance } from "@/server/auth/rbac";
import { loadBranchCashBoards, loadBranchSalesTrends, loadCashMovements, loadCashSessions, loadMidtrans } from "@/lib/cash";
import { CashDashboard } from "@/components/cash/cash-dashboard";
import { awalWib, ringkas, transaksi } from "@/server/penjualan-bersih";
import { fmtWIB } from "@/lib/datetime";

const rp = (n: number) => "Rp " + new Intl.NumberFormat("id-ID").format(Math.round(n));

function todayKeyStr(): string {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}

export default async function FinanceKasPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requireFinance();
  const sp = await searchParams;
  const dateStr = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : todayKeyStr();
  const dateKey = new Date(dateStr + "T00:00:00Z");

  const [y, mo, d] = dateStr.split("-").map(Number);
  const [boards, trends, moves, sessions, hari, midtrans] = await Promise.all([
    loadBranchCashBoards(dateKey),
    loadBranchSalesTrends(),
    loadCashMovements(dateKey),
    loadCashSessions(),
    transaksi(awalWib(y, mo - 1, d), awalWib(y, mo - 1, d + 1)),
    loadMidtrans(awalWib(y, mo - 1, d), awalWib(y, mo - 1, d + 1)),
  ]);
  const sum = ringkas(hari);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-24 font-semibold">Daily Sales</h1>
          <p className="text-14 text-muted-foreground">Penjualan kotor (belum dipotong apa pun) per hari: toko + marketplace + web. Saldo laci & EDC per cabang di bawah.</p>
        </div>
        <form method="get" className="flex items-end gap-2">
          <label className="flex flex-col gap-1 text-12 text-muted-foreground">
            Tanggal
            <input type="date" name="date" defaultValue={dateStr} className="h-9 rounded-md border bg-card px-2 text-14" />
          </label>
          <button type="submit" className="h-9 rounded-md border bg-card px-3 text-14 font-medium">Terapkan</button>
        </form>
      </div>
      <section className="space-y-2">
        <h2 className="text-16 font-semibold">Penjualan kotor {dateStr} · {rp(sum.reduce((n, s) => n + s.kotor, 0))}</h2>
        <div className="flex flex-wrap gap-2 text-14">
          {sum.map((s) => <span key={s.channel} className="rounded-md border bg-card px-3 py-1.5">{s.channel}: <b className="tabular-nums">{rp(s.kotor)}</b> <span className="text-muted-foreground">({s.n})</span></span>)}
          {!sum.length && <span className="text-muted-foreground">Belum ada penjualan.</span>}
        </div>
        {hari.length > 0 && (
          <details className="rounded-lg border bg-card">
            <summary className="cursor-pointer p-3 text-14 font-medium">Daftar {hari.length} transaksi</summary>
            <div className="overflow-x-auto border-t">
              <table className="w-full text-14">
                <thead><tr className="border-b text-left text-muted-foreground">{["Waktu", "Ref", "Channel", "Metode", "Kotor"].map((h) => <th key={h} className="p-3 font-normal">{h}</th>)}</tr></thead>
                <tbody className="[&>tr]:border-b [&>tr:last-child]:border-b-0">
                  {hari.map((r) => (
                    <tr key={r.channel + r.ref}>
                      <td className="whitespace-nowrap p-3">{fmtWIB(r.tgl)}</td>
                      <td className="p-3 font-mono text-12">{r.ref}</td>
                      <td className="p-3">{r.channel}</td>
                      <td className="p-3 text-12">{r.metode}</td>
                      <td className="p-3 tabular-nums">{rp(r.kotor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </section>
      <CashDashboard boards={boards} trends={trends} moves={moves} sessions={sessions} movesDay={dateStr} midtrans={midtrans} />
    </div>
  );
}

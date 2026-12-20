import { requireFinance } from "@/server/auth/rbac";
import { loadBranchCashBoards, loadBranchSalesTrends, loadCashMovements, loadCashSessions, loadMidtrans } from "@/lib/cash";
import { CashDashboard } from "@/components/cash/cash-dashboard";
import { awalWib, ringkas, transaksi } from "@/server/penjualan-bersih";
import { fmtWIB } from "@/lib/datetime";
import { SubmitButton } from "@/components/ui/submit-button";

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
          <p className="mt-1 text-14 text-muted-foreground">Penjualan kotor per hari, belum dipotong biaya: toko, marketplace & web</p>
        </div>
        <form method="get" className="flex items-end gap-2">
          <label className="flex flex-col gap-1 text-12 text-muted-foreground">
            Tanggal
            <input type="date" name="date" defaultValue={dateStr} className="h-9 rounded-md border bg-card px-2 text-14" />
          </label>
          <SubmitButton polos type="submit" className="h-9 rounded-md border bg-card px-3 text-14 font-medium">Terapkan</SubmitButton>
        </form>
      </div>
      <section className="overflow-hidden rounded-2xl border bg-card">
        <div className="flex flex-col gap-4 p-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-12 text-muted-foreground">Penjualan kotor · {new Date(`${dateStr}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</p>
            <p className="mt-1 text-32 font-semibold tabular-nums">{rp(sum.reduce((n, s) => n + s.kotor, 0))}</p>
            <p className="mt-1 text-12 tabular-nums text-muted-foreground">{hari.length} transaksi</p>
          </div>
          <dl className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-3 lg:flex lg:gap-x-8">
            {sum.map((s) => (
              <div key={s.channel}>
                <dt className="text-12 text-muted-foreground">{s.channel} <span className="tabular-nums">· {s.n}</span></dt>
                <dd className="mt-0.5 text-16 font-medium tabular-nums">{rp(s.kotor)}</dd>
              </div>
            ))}
            {!sum.length && <dd className="text-14 text-muted-foreground">Belum ada penjualan</dd>}
          </dl>
        </div>
        {hari.length > 0 && (
          <details className="border-t">
            <summary className="cursor-pointer px-5 py-3 text-14 text-muted-foreground transition-colors hover:text-foreground">Lihat {hari.length} transaksi</summary>
            <div className="overflow-x-auto border-t">
              <table className="w-full text-14">
                <thead><tr className="border-b text-left text-12 text-muted-foreground">{["Waktu", "Ref", "Channel", "Metode", "Kotor"].map((h, i) => <th key={h} className={`px-5 py-3 font-normal ${i === 4 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
                <tbody className="[&>tr]:border-b [&>tr:last-child]:border-b-0">
                  {hari.map((r) => (
                    <tr key={r.channel + r.ref}>
                      <td className="whitespace-nowrap px-5 py-3 tabular-nums">{fmtWIB(r.tgl)}</td>
                      <td className="px-5 py-3 font-mono text-12">{r.ref}</td>
                      <td className="px-5 py-3">{r.channel}</td>
                      <td className="px-5 py-3 text-12 text-muted-foreground">{r.metode}</td>
                      <td className="whitespace-nowrap px-5 py-3 text-right tabular-nums">{rp(r.kotor)}</td>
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

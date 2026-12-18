import type { BranchCashBoardData, SalesTrends, CashMovement, CashSessionRow } from "@/lib/cash";
import { BranchCashTreemap } from "./branch-cash-treemap";
import { BranchSalesChart } from "./branch-sales-chart";
import { CashMovements } from "./cash-movements";
import { TotalSalesChart } from "./total-sales-chart";
import { CashSessionHistory } from "./cash-session-history";

/** Blok dashboard kasir: treemap saldo + riwayat (di dalam) + chart penjualan + riwayat buka/tutup.
 *  Dipakai Finance (/finance, /finance/kas) dan beranda Boss/Admin. */
export function CashDashboard({ boards, trends, moves, sessions, movesDay, midtrans }: { boards: BranchCashBoardData[]; trends: SalesTrends; moves: CashMovement[]; sessions: CashSessionRow[]; movesDay?: string; midtrans?: { id: string; name: string; v: number }[] }) {
  return (
    <div className="flex flex-col gap-5">
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      <div className="reveal min-w-0 flex-1" style={{ animationDelay: "0ms" }}>
        <BranchCashTreemap
          midtrans={midtrans}
          branches={boards.map(({ branch, opened, report, close }) => ({
            id: branch.id,
            name: branch.name,
            opened,
            expected: report.expected,
            close,
          }))}
        >
          <CashMovements rows={moves} defaultDay={movesDay} />
        </BranchCashTreemap>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-5">
        <div className="reveal" style={{ animationDelay: "90ms" }}>
          <BranchSalesChart trends={trends} />
        </div>
        <div className="reveal" style={{ animationDelay: "180ms" }}>
          <TotalSalesChart trends={trends} />
        </div>
      </div>
    </div>
      {/* Lebar penuh: kolom saldo buka/tutup + rincian EDC butuh ruang. */}
      <div className="reveal rounded-xl border bg-card p-4 sm:p-5" style={{ animationDelay: "240ms" }}>
        <CashSessionHistory rows={sessions} />
      </div>
    </div>
  );
}

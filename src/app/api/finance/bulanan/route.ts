import { NextResponse } from "next/server";
import { requireFinance } from "@/server/auth/rbac";
import { awalWib, transaksi } from "@/server/penjualan-bersih";

const sel = (v: string | number) => {
  const s = String(v);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Unduh Monthly Sales per transaksi (CSV ; untuk Excel Indonesia). */
export async function GET(req: Request) {
  await requireFinance();
  const b = new URL(req.url).searchParams.get("bulan") ?? "";
  if (!/^\d{4}-\d{2}$/.test(b)) return new NextResponse("bulan=YYYY-MM", { status: 400 });
  const [y, m] = b.split("-").map(Number);
  const rows = await transaksi(awalWib(y, m - 1), awalWib(y, m));
  const head = ["Tanggal", "Ref", "Channel", "Metode", "Kotor", "Potongan", "Rincian potongan", "Bersih", "Status"];
  const body = rows.map((r) => [
    new Date(r.tgl.getTime() + 7 * 3600_000).toISOString().slice(0, 16).replace("T", " "),
    r.ref, r.channel, r.metode, r.kotor, r.kotor - r.bersih,
    r.potongan.map((p) => `${p.jenis} ${p.amount}`).join(" | "),
    r.bersih, r.status,
  ].map(sel).join(";"));
  return new NextResponse("\uFEFF" + [head.join(";"), ...body].join("\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="monthly-sales-${b}.csv"` },
  });
}

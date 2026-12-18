"use client";

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type TitikBulan = { label: string; kotor: number; bersih: number; estimasi: boolean };
const rupiah = (n: number) => "Rp " + new Intl.NumberFormat("id-ID").format(Math.round(n));
const compact = (n: number) => (n >= 1_000_000 ? new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(n / 1_000_000) + " jt" : n >= 1000 ? Math.round(n / 1000) + " rb" : String(n));
const TICK = { fill: "var(--muted-foreground)", fontSize: 11, fontFamily: "var(--font-mono, ui-monospace)" };

type TipProps = { active?: boolean; label?: string; payload?: { name?: string; value?: number; payload?: TitikBulan }[] };
function Tip({ active, label, payload }: TipProps) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-lg border bg-card px-3 py-2 text-12 shadow-sm">
      <div className="text-muted-foreground">{label}{p?.estimasi ? " · ada estimasi" : ""}</div>
      {p && (
        <div className="mt-1 grid grid-cols-[auto_auto] gap-x-4 tabular-nums">
          <span className="text-muted-foreground">Kotor</span><span className="text-right">{rupiah(p.kotor)}</span>
          <span className="text-muted-foreground">Potongan</span><span className="text-right">−{rupiah(p.kotor - p.bersih)}</span>
          <span>Bersih</span><span className="text-right font-medium">{rupiah(p.bersih)}</span>
        </div>
      )}
    </div>
  );
}

/** Monthly Sales: kotor (abu) vs bersih (hijau) per bulan; bulan terpilih = terakhir, paling terang. */
export function BulananChart({ data }: { data: TitikBulan[] }) {
  const last = data.length - 1;
  return (
    <section className="rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-14 font-medium">Kotor vs bersih, 6 bulan</h2>
        <div className="flex items-center gap-4 text-12 text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-muted-foreground/35" />Kotor</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-success" />Bersih</span>
          <span>* ada estimasi</span>
        </div>
      </div>
      <div className="mt-4 h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data.map((x) => ({ ...x, label: x.estimasi ? `${x.label}*` : x.label }))} margin={{ left: 0, right: 0, top: 4 }} barGap={4} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={TICK} />
            <YAxis tickFormatter={compact} tickLine={false} axisLine={false} tick={TICK} width={64} />
            <Tooltip content={<Tip />} cursor={{ fill: "var(--muted)", opacity: 0.4 }} />
            <Bar dataKey="kotor" fill="var(--muted-foreground)" fillOpacity={0.3} radius={[4, 4, 0, 0]} maxBarSize={32} />
            <Bar dataKey="bersih" radius={[4, 4, 0, 0]} maxBarSize={32}>
              {data.map((_, i) => <Cell key={i} fill="var(--success)" fillOpacity={i === last ? 1 : 0.45} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

"use client";

import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type TitikBulan = { label: string; kotor: number; bersih: number; estimasi: boolean };
const rupiah = (n: number) => "Rp " + new Intl.NumberFormat("id-ID").format(Math.round(n));
const compact = (n: number) => (n >= 1_000_000 ? (n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0) + "jt" : n >= 1000 ? Math.round(n / 1000) + "rb" : String(n));

type TipProps = { active?: boolean; label?: string; payload?: { name?: string; value?: number; payload?: TitikBulan }[] };
function Tip({ active, label, payload }: TipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-card px-2.5 py-1.5 text-12 shadow-xl">
      <div className="text-muted-foreground">{label}{payload[0].payload?.estimasi ? " · estimasi" : ""}</div>
      {payload.map((p) => <div key={p.name} className="tabular-nums">{p.name}: <b className="font-medium">{rupiah(Number(p.value ?? 0))}</b></div>)}
    </div>
  );
}

/** Monthly Sales: kotor vs bersih per bulan; bulan yang masih ada potongan estimasi ditandai "*". */
export function BulananChart({ data }: { data: TitikBulan[] }) {
  const d = data.map((x) => ({ ...x, label: x.estimasi ? `${x.label}*` : x.label }));
  return (
    <section className="rounded-2xl border bg-card p-5">
      <p className="text-12 text-muted-foreground">Kotor vs bersih per bulan · * = masih ada potongan estimasi</p>
      <div className="mt-3 h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={d} margin={{ left: 0, right: 8, top: 8 }}>
            <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
            <YAxis tickFormatter={compact} tickLine={false} axisLine={false} fontSize={12} width={48} />
            <Tooltip content={<Tip />} cursor={{ fill: "rgba(127,127,127,0.08)" }} />
            <Bar dataKey="kotor" name="Kotor" fill="#94a3b8" radius={[4, 4, 0, 0]} />
            <Bar dataKey="bersih" name="Bersih" fill="#22c55e" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

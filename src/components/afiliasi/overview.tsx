"use client";

import { useState, useTransition } from "react";
import { ajukanWithdraw } from "@/server/actions/afiliasi";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { History, ShoppingBag, Wallet } from "lucide-react";
import { SubmitButton } from "@/components/ui/submit-button";

const rp = (n: number) => "Rp" + n.toLocaleString("id-ID");
const compact = (n: number) => (n >= 1_000_000 ? (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "jt" : n >= 1000 ? Math.round(n / 1000) + "rb" : String(n));
const tglPendek = (s: string) => new Date(s + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "short" });
const RENTANG = [7, 30, 90] as const;
const UNGU = "#6d5dfc";

type Hari = { tgl: string; terjual: number; untung: number };
type TipProps = { active?: boolean; payload?: { payload: Hari }[] };
function Tip({ active, payload }: TipProps) {
  if (!active || !payload?.length) return null;
  const h = payload[0].payload;
  return (
    <div className="rounded-lg bg-foreground px-3 py-2 text-12 text-background shadow-xl">
      <p><b className="text-14">{h.terjual}</b> terjual</p>
      <p><b className="text-14">{rp(h.untung)}</b> untung</p>
    </div>
  );
}

/** Dashboard affiliator: Sales Overview (barang terjual & keuntungan) + kartu Payout. */
export function OverviewAfiliasi({ hari, saldo, tertahan, diproses, totalPenjualan, prevPayout }: { hari: Hari[]; saldo: number; tertahan: number; diproses: number; totalPenjualan: number; prevPayout: number }) {
  const [n, setN] = useState<(typeof RENTANG)[number]>(30);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const tarik = () => confirm(`Tarik seluruh saldo ${rp(saldo)}?`) && start(async () => { const r = await ajukanWithdraw(); setMsg({ ok: r.ok, text: r.message }); });
  const data = hari.slice(-n);
  const terjual = data.reduce((s, h) => s + h.terjual, 0);
  const untung = data.reduce((s, h) => s + h.untung, 0);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <section className="rounded-2xl border bg-card p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-20 font-semibold">Sales Overview</h2>
          <select className="h-8 rounded-md border bg-background px-2 text-12" value={n} onChange={(e) => setN(Number(e.target.value) as typeof n)}>
            {RENTANG.map((r) => <option key={r} value={r}>{r} hari terakhir</option>)}
          </select>
        </div>
        <div className="mt-2 flex gap-8">
          <div>
            <p className="text-12 text-muted-foreground">Terjual {n} hari</p>
            <p className="text-24 font-bold tabular-nums">{terjual.toLocaleString("id-ID")}</p>
          </div>
          <div>
            <p className="text-12 text-muted-foreground">Keuntungan {n} hari</p>
            <p className="text-24 font-bold tabular-nums">{rp(untung)}</p>
          </div>
        </div>
        <div className="mt-3 h-[220px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
              <defs>
                <linearGradient id="afiliasi-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={UNGU} stopOpacity={0.25} />
                  <stop offset="100%" stopColor={UNGU} stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="tgl" tickFormatter={tglPendek} tickLine={false} axisLine={false} tickMargin={8} fontSize={11} stroke="currentColor" className="text-muted-foreground" interval="preserveStartEnd" minTickGap={24} />
              <YAxis yAxisId="q" width={32} tickLine={false} axisLine={false} fontSize={10} stroke="currentColor" className="text-muted-foreground" allowDecimals={false} />
              <YAxis yAxisId="u" orientation="right" width={44} tickLine={false} axisLine={false} fontSize={10} stroke="currentColor" className="text-muted-foreground" tickFormatter={(v) => compact(Number(v))} />
              <Tooltip content={<Tip />} cursor={{ fill: UNGU, fillOpacity: 0.08 }} />
              <Area yAxisId="u" type="monotone" dataKey="untung" stroke="none" fill="url(#afiliasi-fill)" />
              <Area yAxisId="q" type="monotone" dataKey="terjual" stroke={UNGU} strokeWidth={2.5} fill="none" dot={false} activeDot={{ r: 5 }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>
      <section className="space-y-3 rounded-2xl bg-blue-600 p-4 text-white">
        <h2 className="font-semibold">Saldo</h2>
        {[
          { icon: Wallet, label: "Saldo kamu (bisa ditarik)", nilai: saldo, warna: "bg-blue-100 text-blue-700", sub: tertahan > 0 ? `+ ${rp(tertahan)} komisi tertahan (barang belum sampai)` : "" },
          { icon: ShoppingBag, label: "Total penjualan", nilai: totalPenjualan, warna: "bg-amber-100 text-amber-700" },
          { icon: History, label: "Payout sebelumnya", nilai: prevPayout, warna: "bg-emerald-100 text-emerald-700" },
        ].map((k) => (
          <div key={k.label} className="flex items-center gap-3 rounded-xl border border-white/20 bg-white/10 p-3">
            <div className={`flex size-11 items-center justify-center rounded-full ${k.warna}`}><k.icon className="size-5" /></div>
            <div>
              <p className="text-12 text-white/80">{k.label}</p>
              <p className="text-20 font-bold tabular-nums">{rp(k.nilai)}</p>
              {"sub" in k && k.sub && <p className="text-12 text-white/80">{k.sub}</p>}
            </div>
          </div>
        ))}
        <SubmitButton polos loading={!!pending} type="button" disabled={pending || saldo <= 0 || diproses > 0} onClick={tarik} className="h-11 w-full rounded-xl bg-white font-semibold text-blue-700 disabled:opacity-50">
          {"Withdraw saldo"}
        </SubmitButton>
        {diproses > 0 && <p className="text-12 text-white/90">Withdraw {rp(diproses)} sedang diproses — kamu dapat WA setelah ditransfer.</p>}
        {msg && <p className={`text-12 ${msg.ok ? "text-white" : "text-red-200"}`}>{msg.text}</p>}
        <p className="text-12 text-white/70">Komisi masuk saat pelanggan transfer, bisa ditarik setelah barang sampai. Total penjualan = harga jual kamu ke pelanggan.</p>
      </section>
    </div>
  );
}

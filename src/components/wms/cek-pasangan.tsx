"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { benarkanMassal, putusPasangan } from "@/server/actions/wms";
import { SubmitButton } from "@/components/ui/submit-button";

type Row = { kode: string; acc: string; sku: string; hub: string; skor: number; stok: string; img: string | null };

export function CekPasangan({ rows }: { rows: Row[] }) {
  const [done, setDone] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const n90 = rows.filter((r) => r.skor >= 0.9).length;
  const putus = (r: Row, benar: boolean) =>
    start(async () => {
      const res = await putusPasangan(r.kode, r.sku, benar);
      setDone((d) => ({ ...d, [`${r.kode}|${r.sku}`]: res.message }));
    });
  if (!rows.length) return <p className="rounded-lg border bg-card p-4 text-center text-14 text-muted-foreground">Tidak ada pasangan yang perlu dicek.</p>;
  return (
    <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-3 text-14">
      <SubmitButton polos loading={!!pending} disabled={pending || !n90} onClick={() => start(async () => { setMsg((await benarkanMassal(0.9)).message); router.refresh(); })} className="h-10 rounded-md bg-primary px-4 font-medium text-primary-foreground disabled:opacity-50">Benarkan semua mirip ≥90% ({n90})</SubmitButton>
      {msg && <span className="text-muted-foreground">{msg}</span>}
    </div>
    <div className="divide-y rounded-lg border bg-card text-14">
      {rows.map((r) => {
        const k = `${r.kode}|${r.sku}`;
        return (
          <div key={k} className="grid gap-3 p-3 [content-visibility:auto] [contain-intrinsic-size:auto_88px] md:grid-cols-[1fr_1fr_auto] md:items-center">
            <div>
              <p className="text-12 text-muted-foreground">Accurate · {r.kode} · {r.stok}</p>
              <p className="font-medium">{r.acc}</p>
            </div>
            <div className="flex items-start gap-3">
              <div className="size-16 shrink-0 overflow-hidden rounded-md bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element -- foto CDN marketplace, lazy */}
                {r.img && <img src={r.img} alt="" loading="lazy" decoding="async" className="size-full object-cover" />}
              </div>
              <div>
              <p className="text-12 text-muted-foreground">Hub · <span className="font-mono">{r.sku}</span> · mirip {Math.round(r.skor * 100)}%</p>
              <p className="font-medium">{r.hub}</p>
              </div>
            </div>
            {done[k] ? (
              <p className="text-12 text-muted-foreground md:w-56">{done[k]}</p>
            ) : (
              <div className="flex gap-2">
                <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => putus(r, true)} className="h-10 rounded-md bg-primary px-4 font-medium text-primary-foreground disabled:opacity-50">Benar</SubmitButton>
                <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => putus(r, false)} className="h-10 rounded-md border px-4 disabled:opacity-50">Salah</SubmitButton>
              </div>
            )}
          </div>
        );
      })}
    </div>
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { tukarCari, tukarPengganti, tukarSimpan } from "@/server/actions/tukar-web";

type Nota = Extract<Awaited<ReturnType<typeof tukarCari>>, { ok: true }>;
type Calon = Awaited<ReturnType<typeof tukarPengganti>>[number];
const rp = (n: number) => "Rp " + n.toLocaleString("id-ID");

export function TukarBarang({ awal = "" }: { awal?: string }) {
  const [no, setNo] = useState(awal); // ?no= dari After Sales
  const [nota, setNota] = useState<Nota | null>(null);
  const [pilih, setPilih] = useState<Nota["lines"][number] | null>(null);
  const [q, setQ] = useState("");
  const [calon, setCalon] = useState<Calon[] | null>(null);
  const [baru, setBaru] = useState<Calon | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const cari = (n = no) =>
    start(async () => {
      const r = await tukarCari(n);
      setPilih(null); setCalon(null); setBaru(null);
      if (!r.ok) { setNota(null); return setMsg({ ok: false, text: r.message }); }
      setNota(r);
    });
  const cariCalon = () => pilih && start(async () => { setBaru(null); setCalon(await tukarPengganti(q, pilih.price)); });
  const simpan = () =>
    nota && pilih && baru &&
    start(async () => {
      const r = await tukarSimpan({ orderSn: nota.orderSn, lama: pilih.name, upc: baru.upc });
      setMsg({ ok: r.ok, text: r.message });
      if (r.ok) cari(nota.orderSn);
    });

  const btn = "h-10 rounded-md px-4 text-14 font-medium disabled:opacity-40";
  return (
    <div className="space-y-4">
      <form onSubmit={(e) => { e.preventDefault(); setMsg(null); cari(); }} className="flex gap-2">
        <input value={no} onChange={(e) => setNo(e.target.value)} placeholder="No. pesanan (mis. TIRT-261231-3531)" className="h-10 min-w-0 flex-1 rounded-md border bg-background px-3 text-14" />
        <button disabled={pending || !no.trim()} className={`${btn} bg-primary text-primary-foreground`}>Cari</button>
      </form>
      {msg && <p role="alert" className={`rounded-md px-3 py-2 text-14 ${msg.ok ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}>{msg.text}</p>}

      {nota && (
        <section className="space-y-2 rounded-lg border p-3">
          <p className="text-14"><b>{nota.orderSn}</b> · {nota.buyer}</p>
          <p className="text-12 text-muted-foreground">Pilih barang yang ditukar:</p>
          {nota.lines.map((l) => (
            <button key={l.name} type="button" onClick={() => { setPilih(l); setCalon(null); setBaru(null); setQ(l.name.replace(/\s+-\s+[^-]{1,12}$/, "")); }} className={`flex w-full items-start justify-between gap-3 rounded-md border px-3 py-2 text-left text-14 ${pilih?.name === l.name ? "border-primary bg-primary/5" : ""}`}>
              <span className="min-w-0">
                <span className="block break-words">{l.qty}× {l.name}</span>
                <span className="block text-12 text-muted-foreground">Cabang penyiap: {l.cabang}{l.note ? ` · ${l.note}` : ""}</span>
              </span>
              <span className="shrink-0 tabular-nums">{rp(l.price)}</span>
            </button>
          ))}
          {nota.riwayat.length > 0 && <p className="text-12 text-muted-foreground">Riwayat tukar: {nota.riwayat.map((t) => `${t.dari} → ${t.ke}`).join(" · ")}</p>}
        </section>
      )}

      {pilih && (
        <section className="space-y-2 rounded-lg border p-3">
          <p className="text-14">Pengganti untuk <b>{pilih.name}</b> (maks {rp(pilih.price)})</p>
          <form onSubmit={(e) => { e.preventDefault(); cariCalon(); }} className="flex gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama barang pengganti" className="h-10 min-w-0 flex-1 rounded-md border bg-background px-3 text-14" />
            <button disabled={pending || !q.trim()} className={`${btn} border`}>Cari</button>
          </form>
          {calon && !calon.length && <p className="text-14 text-muted-foreground">Tidak ada barang dengan harga ≤ {rp(pilih.price)}.</p>}
          <div className="max-h-80 space-y-1 overflow-y-auto">
            {calon?.map((c) => (
              <button key={c.upc} type="button" onClick={() => setBaru(c)} className={`flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2 text-left text-14 ${baru?.upc === c.upc ? "border-primary bg-primary/5" : ""}`}>
                <span className="min-w-0">
                  <span className="block break-words">{c.name}</span>
                  <span className="block text-12 text-muted-foreground">Stok total {c.stok.reduce((n, s) => n + s.qty, 0)}</span>
                </span>
                <span className="shrink-0 tabular-nums">{rp(c.harga)}</span>
              </button>
            ))}
          </div>
          <button type="button" disabled={pending || !baru} onClick={simpan} className={`${btn} w-full bg-primary text-primary-foreground`}>
            {baru ? `Tukar jadi ${baru.name}` : "Pilih barang pengganti"}
          </button>
        </section>
      )}
    </div>
  );
}

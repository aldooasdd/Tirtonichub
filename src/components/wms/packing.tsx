"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ScanInput } from "./scan-input";
import { cekPacking } from "@/lib/wms";
import { simpanPacking } from "@/server/actions/wms";
import { SubmitButton } from "@/components/ui/submit-button";

export type OrderPack = { platform: string; orderSn: string; resi: string | null; buyer: string | null; kurir: string | null; packed: boolean; items: { sku: string | null; nama: string; qty: number }[] };

let ctxAudio: AudioContext | null = null;
/** Bunyi: salah = nada rendah panjang, benar = nada tinggi pendek. */
function bunyi(ok: boolean) {
  try {
    ctxAudio ??= new AudioContext();
    const o = ctxAudio.createOscillator();
    o.frequency.value = ok ? 1200 : 220;
    o.connect(ctxAudio.destination);
    o.start();
    o.stop(ctxAudio.currentTime + (ok ? 0.08 : 0.6));
  } catch { /* tanpa suara */ }
}

export function CekPacking({ orders, plat }: { orders: OrderPack[]; plat: Record<string, string> }) {
  const router = useRouter();
  const [aktif, setAktif] = useState<OrderPack | null>(null);
  const [scan, setScan] = useState<Record<string, number>>({});
  const [manual, setManual] = useState<Set<number>>(new Set());
  const [salah, setSalah] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const cari = useRef<HTMLInputElement>(null);
  const epcs = useRef(new Set<string>());

  const buka = (raw: string) => {
    const q = raw.trim().toLowerCase();
    const o = orders.find((x) => x.orderSn.toLowerCase() === q || x.resi?.toLowerCase() === q);
    setMsg(o ? null : { ok: false, text: `Pesanan / resi "${raw}" tidak ada di daftar siap kirim.` });
    if (!o) return bunyi(false);
    setAktif(o); setScan({}); setManual(new Set()); setSalah(""); epcs.current = new Set();
  };

  const bersku = useMemo(() => {
    if (!aktif) return [];
    const m = new Map<string, { sku: string; qty: number }>();
    for (const i of aktif.items) if (i.sku) { const k = i.sku.toLowerCase(); m.set(k, { sku: i.sku, qty: (m.get(k)?.qty ?? 0) + i.qty }); }
    return [...m.values()];
  }, [aktif]);
  const hasil = cekPacking(bersku, scan);
  const tanpaSku = aktif?.items.map((i, n) => (i.sku ? -1 : n)).filter((n) => n >= 0) ?? [];
  const beres = hasil.beres && tanpaSku.every((n) => manual.has(n));

  const onBarang = (b: { sku: string; nama: string }, epc?: string) => {
    if (epc) { if (epcs.current.has(epc)) return; epcs.current.add(epc); }
    const k = b.sku.toLowerCase();
    const h = bersku.find((x) => x.sku.toLowerCase() === k);
    if (!h) { setSalah(`SALAH BARANG: ${b.nama} (${b.sku}) tidak ada di pesanan ini!`); return bunyi(false); }
    if ((scan[k] ?? 0) >= h.qty) { setSalah(`KELEBIHAN: ${b.nama} sudah cukup ${h.qty}.`); return bunyi(false); }
    setSalah(""); bunyi(true);
    setScan((s) => ({ ...s, [k]: (s[k] ?? 0) + 1 }));
  };

  const selesai = () =>
    start(async () => {
      if (!aktif) return;
      const r = await simpanPacking(aktif.platform, aktif.orderSn, aktif.items.map((i, n) => ({ sku: i.sku ?? "", nama: i.nama, qty: i.qty, scan: i.sku ? Math.min(i.qty, scan[i.sku.toLowerCase()] ?? 0) : manual.has(n) ? i.qty : 0 })));
      setMsg({ ok: r.ok, text: r.message });
      if (r.ok) { setAktif(null); router.refresh(); setTimeout(() => cari.current?.focus(), 50); }
    });

  const belum = orders.filter((o) => !o.packed);
  return (
    <div className="space-y-3">
      <input ref={cari} autoFocus placeholder="Scan resi / ketik no. pesanan, lalu Enter" onKeyDown={(e) => { if (e.key === "Enter") { buka(e.currentTarget.value); e.currentTarget.value = ""; } }} className="h-11 w-full rounded-md border bg-card px-3 text-16" />
      {msg && <p className={`text-14 ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p>}

      {aktif && (
        <section className={`space-y-3 rounded-lg border-2 bg-card p-4 ${salah ? "border-destructive" : beres ? "border-emerald-500" : "border-border"}`}>
          <div className="flex flex-wrap items-center gap-2">
            <b>{aktif.orderSn}</b>
            <span className="text-14 text-muted-foreground">{plat[aktif.platform] ?? aktif.platform} · {aktif.buyer ?? "-"} · {aktif.kurir ?? ""} {aktif.resi ?? ""}</span>
            {aktif.packed && <span className="rounded bg-emerald-500/15 px-2 text-12 text-emerald-700">sudah pernah dicek</span>}
            <button onClick={() => setAktif(null)} className="ml-auto text-12 text-muted-foreground underline">Tutup</button>
          </div>
          {salah && <p className="rounded-md bg-destructive p-3 text-16 font-bold text-white">{salah}</p>}
          <ScanInput onBarang={onBarang} onTak={() => { setSalah("Kode tidak dikenal — cek barangnya."); bunyi(false); }} disabled={busy} />
          <table className="w-full text-14">
            <tbody>
              {aktif.items.map((i, n) => {
                const s = i.sku ? (scan[i.sku.toLowerCase()] ?? 0) : manual.has(n) ? i.qty : 0;
                const ok = i.sku ? s >= (bersku.find((x) => x.sku.toLowerCase() === i.sku!.toLowerCase())?.qty ?? i.qty) : manual.has(n);
                return (
                  <tr key={n} className={`border-b last:border-b-0 ${ok ? "bg-emerald-500/10" : ""}`}>
                    <td className="p-2">{i.nama}<span className="block text-12 text-muted-foreground">{i.sku ?? "tanpa SKU — cek manual"}</span></td>
                    <td className="p-2 text-right text-18 font-semibold tabular-nums">{i.sku ? `${s} / ${i.qty}` : (
                      <label className="flex items-center justify-end gap-1 text-14 font-normal"><input type="checkbox" checked={manual.has(n)} onChange={(e) => setManual((m) => { const x = new Set(m); if (e.target.checked) x.add(n); else x.delete(n); return x; })} /> {i.qty} pcs sudah dicek</label>
                    )}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center gap-2">
            <SubmitButton polos loading={!!busy} disabled={!beres || busy} onClick={selesai} className="h-11 rounded-md bg-primary px-5 text-14 font-semibold text-primary-foreground disabled:opacity-40">Selesai, cocok</SubmitButton>
            {!beres && <span className="text-12 text-muted-foreground">Kurang: {hasil.kurang.map((k) => k.sku).join(", ") || "konfirmasi barang tanpa SKU"}</span>}
            <button onClick={() => { setScan({}); setManual(new Set()); setSalah(""); epcs.current = new Set(); }} className="h-11 rounded-md border px-3 text-14">Ulang scan</button>
            {aktif.platform === "SHOPEE" && <a href={`/api/channel/shopee-label?sn=${aktif.orderSn}`} target="_blank" rel="noreferrer" className="h-11 rounded-md border px-3 py-3 text-14">Cetak label Shopee</a>}
          </div>
        </section>
      )}

      <div className="divide-y rounded-lg border bg-card text-14">
        {belum.length === 0 && <p className="p-4 text-center text-muted-foreground">Semua pesanan siap kirim sudah dicek.</p>}
        {belum.map((o) => (
          <button key={`${o.platform}:${o.orderSn}`} onClick={() => buka(o.orderSn)} className="flex w-full flex-wrap items-center gap-2 p-3 text-left hover:bg-muted">
            <span className="font-medium">{o.orderSn}</span>
            <span className="text-12 text-muted-foreground">{plat[o.platform] ?? o.platform} · {o.buyer ?? "-"}</span>
            <span className="ml-auto text-12">{o.items.reduce((n, i) => n + i.qty, 0)} pcs</span>
          </button>
        ))}
      </div>
    </div>
  );
}

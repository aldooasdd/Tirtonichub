"use client";

import { useRef, useState, useTransition } from "react";
import { wmsScan } from "@/server/actions/wms";
import type { BarangWms } from "@/server/wms";

/** Input scan WMS: barcode Zebra / ketik SKU / nama, atau sapu RFID (tiap tag = kode + Enter). onBarang dipanggil tiap barang ketemu. */
export function ScanInput({ onBarang, onTak, disabled }: { onBarang: (b: BarangWms, epc?: string) => void; onTak?: (code: string, error: string) => void; disabled?: boolean }) {
  const [pilihan, setPilihan] = useState<BarangWms[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const ref = useRef<HTMLInputElement>(null);
  const kirim = (raw: string) => {
    const q = raw.trim();
    if (!q) return;
    if (ref.current) ref.current.value = "";
    start(async () => {
      try {
        const r = await wmsScan(q);
        if ("barang" in r) { setPilihan([]); setMsg(""); onBarang(r.barang, r.epc); }
        else if ("pilihan" in r) setPilihan(r.pilihan);
        else { setMsg(r.error); onTak?.(r.epc ?? q, r.error); }
      } catch {
        setMsg("Gagal mencari. Cek koneksi.");
      }
    });
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <input ref={ref} autoFocus disabled={disabled} placeholder="Scan barcode / RFID, atau ketik SKU / nama lalu Enter"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); kirim(e.currentTarget.value); } }}
          className="h-10 min-w-0 flex-1 rounded-md border bg-card px-3 text-14" />
        {busy && <span className="text-12 text-muted-foreground">…</span>}
      </div>
      {msg && <p className="text-12 text-destructive">{msg}</p>}
      {pilihan.length > 0 && (
        <div className="max-h-64 divide-y overflow-y-auto rounded-md border bg-card text-14">
          {pilihan.map((b) => (
            <button key={b.sku} type="button" onClick={() => { setPilihan([]); onBarang(b); ref.current?.focus(); }} className="flex w-full items-center gap-2 p-2 text-left hover:bg-muted">
              <span className="min-w-0 flex-1 truncate">{b.nama}</span><span className="text-12 text-muted-foreground">{b.sku}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

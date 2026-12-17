"use client";

import { useDeferredValue, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { imporHargaPos } from "@/server/actions/pos-harga";

type Row = { sku: string; name: string; price: number; sumber: string; img: string | null };
export const LABEL_SUMBER: Record<string, { t: string; c: string }> = {
  ACCURATE: { t: "Accurate", c: "bg-success/15 text-success" },
  WEBSITE: { t: "Harga web", c: "bg-sky-500/15 text-sky-600" },
  TOKOPEDIA: { t: "Harga Tokopedia", c: "bg-amber-500/15 text-amber-600" },
  SHOPEE: { t: "Harga Shopee", c: "bg-amber-500/15 text-amber-600" },
  JASA: { t: "Jasa", c: "bg-muted text-muted-foreground" },
};
const rp = (n: number) => "Rp " + n.toLocaleString("id-ID");

export function ProdukPos({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [f, setF] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  const dq = useDeferredValue(q.trim().toLowerCase());
  const hitung = useMemo(() => rows.reduce<Record<string, number>>((a, r) => ((a[r.sumber] = (a[r.sumber] ?? 0) + 1), a), {}), [rows]);
  const shown = useMemo(() => {
    const w = dq.split(/\s+/).filter(Boolean);
    return rows.filter((r) => (!f || (f === "MP" ? r.sumber === "SHOPEE" || r.sumber === "TOKOPEDIA" : r.sumber === f)) && w.every((x) => `${r.name} ${r.sku}`.toLowerCase().includes(x)));
  }, [rows, f, dq]);

  return (
    <div className="space-y-4">
      <form
        action={(fd) => start(async () => { setMsg(await imporHargaPos(fd)); router.refresh(); })}
        className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4"
      >
        <div className="flex-1 text-14">
          <p className="font-medium">Upload harga toko dari Accurate</p>
          <p className="text-muted-foreground">Accurate → Persediaan → Barang &amp; Jasa → Ekspor ke Excel. Pilih semua file sekaligus (maks. 1.000 barang per file).</p>
        </div>
        <input type="file" name="file" accept=".xlsx" multiple required className="text-14" />
        <button disabled={pending} className="h-10 rounded-md bg-primary px-4 font-medium text-primary-foreground disabled:opacity-50">{pending ? "Memproses…" : "Upload"}</button>
        {msg && <p className={`w-full text-14 ${msg.ok ? "text-success" : "text-destructive"}`}>{msg.message}</p>}
      </form>

      <div className="flex flex-wrap items-center gap-2 text-14">
        {[["", "Semua", rows.length], ["ACCURATE", "Accurate", hitung.ACCURATE ?? 0], ["WEBSITE", "Harga web", hitung.WEBSITE ?? 0], ["MP", "Harga marketplace", (hitung.SHOPEE ?? 0) + (hitung.TOKOPEDIA ?? 0)]].map(([k, l, n]) => (
          <button key={k} onClick={() => setF(k as string)} className={`rounded-full border px-3 py-1 ${f === k ? "border-primary bg-primary text-primary-foreground" : ""}`}>{l} · {(n as number).toLocaleString("id-ID")}</button>
        ))}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama / SKU" className="ml-auto h-9 min-w-[14rem] rounded-md border bg-card px-3" />
      </div>

      <div className="overflow-hidden rounded-lg border bg-card">
        <table className="w-full text-14">
          <thead><tr className="border-b text-left text-12 text-muted-foreground"><th className="px-3 py-2 font-medium">Barang</th><th className="px-3 py-2 font-medium">SKU</th><th className="px-3 py-2 text-right font-medium">Harga kasir</th><th className="px-3 py-2 font-medium">Sumber</th></tr></thead>
          <tbody>
            {shown.slice(0, 300).map((r) => (
              <tr key={r.sku} className="border-b last:border-0">
                <td className="px-3 py-1.5">{r.name}</td>
                <td className="px-3 py-1.5 font-mono text-12 text-muted-foreground">{r.sku}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{rp(r.price)}</td>
                <td className="px-3 py-1.5"><span className={`rounded-full px-2 py-0.5 text-12 ${LABEL_SUMBER[r.sumber]?.c ?? ""}`}>{LABEL_SUMBER[r.sumber]?.t ?? r.sumber}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length > 300 && <p className="border-t px-3 py-2 text-12 text-muted-foreground">Menampilkan 300 dari {shown.length.toLocaleString("id-ID")} — persempit dengan cari / filter.</p>}
      </div>
    </div>
  );
}

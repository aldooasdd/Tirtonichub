"use client";

import { useDeferredValue, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { imporHargaPos, isiHargaToko } from "@/server/actions/pos-harga";
import { SubmitButton } from "@/components/ui/submit-button";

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
  const belum = (r: Row) => r.price <= 0 && r.sumber !== "JASA";
  const shown = useMemo(() => {
    const w = dq.split(/\s+/).filter(Boolean);
    return rows.filter((r) => (!f || (f === "BELUM" ? belum(r) : r.sumber === f)) && w.every((x) => `${r.name} ${r.sku}`.toLowerCase().includes(x)));
  }, [rows, f, dq]);
  const nBelum = useMemo(() => rows.filter(belum).length, [rows]);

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
        <SubmitButton polos loading={!!pending} disabled={pending} className="h-10 rounded-md bg-primary px-4 font-medium text-primary-foreground disabled:opacity-50">Upload</SubmitButton>
        {msg && <p className={`w-full text-14 ${msg.ok ? "text-success" : "text-destructive"}`}>{msg.message}</p>}
      </form>

      <div className="flex flex-wrap items-center gap-2 text-14">
        {[["", "Semua", rows.length], ["ACCURATE", "Ada harga Accurate", hitung.ACCURATE ?? 0], ["BELUM", "Belum ada harga", nBelum]].map(([k, l, n]) => (
          <button key={k} onClick={() => setF(k as string)} className={`rounded-full border px-3 py-1 ${f === k ? "border-primary bg-primary text-primary-foreground" : ""}`}>{l} · {(n as number).toLocaleString("id-ID")}</button>
        ))}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama / SKU" className="ml-auto h-9 min-w-[14rem] rounded-md border bg-card px-3" />
      </div>

      <div className="overflow-hidden rounded-lg border bg-card">
        <table className="w-full text-14">
          <thead><tr className="border-b text-left text-12 text-muted-foreground"><th className="px-3 py-2 font-medium">Barang</th><th className="px-3 py-2 font-medium">SKU</th><th className="px-3 py-2 font-medium">Harga kasir (isi manual)</th><th className="px-3 py-2 font-medium">Sumber</th></tr></thead>
          <tbody>
            {shown.map((r) => <BarisHarga key={r.sku} r={r} onSaved={() => router.refresh()} />)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function BarisHarga({ r, onSaved }: { r: Row; onSaved: () => void }) {
  const [val, setVal] = useState(r.price > 0 ? String(r.price) : "");
  const [pending, start] = useTransition();
  const [ok, setOk] = useState(false);
  const simpan = () => {
    const p = Number(val.replace(/\D/g, "")) || 0;
    if (p === (r.price > 0 ? r.price : 0)) return;
    start(async () => { const res = await isiHargaToko(r.sku, p); if (res.ok) { setOk(true); onSaved(); } else alert(res.message ?? "Gagal"); });
  };
  const belum = r.price <= 0 && r.sumber !== "JASA";
  return (
    <tr className="border-b last:border-0 [content-visibility:auto] [contain-intrinsic-size:auto_44px]">
      <td className="px-3 py-1.5">{r.name}</td>
      <td className="px-3 py-1.5 font-mono text-12 text-muted-foreground">{r.sku}</td>
      <td className="px-3 py-1.5">
        {r.sumber === "JASA" ? (
          <span className="tabular-nums">{rp(r.price)}</span>
        ) : (
          <span className="flex items-center gap-2">
            <input inputMode="numeric" value={val ? Number(val.replace(/\D/g, "")).toLocaleString("id-ID") : ""} onChange={(e) => { setVal(e.target.value.replace(/\D/g, "")); setOk(false); }}
              placeholder={belum ? "Harga belum ada" : "0"} className={`h-8 w-32 rounded-md border bg-background px-2 text-right tabular-nums ${belum && !val ? "border-destructive placeholder:text-destructive" : ""}`} />
            <SubmitButton polos loading={!!pending} disabled={pending} onClick={simpan} className="h-8 rounded-md bg-primary px-3 text-12 font-medium text-primary-foreground disabled:opacity-40">{ok ? "✓" : "Simpan"}</SubmitButton>
          </span>
        )}
      </td>
      <td className="px-3 py-1.5"><span className={`rounded-full px-2 py-0.5 text-12 ${belum ? "bg-destructive/15 text-destructive" : LABEL_SUMBER[r.sumber]?.c ?? ""}`}>{belum ? "Belum ada harga" : LABEL_SUMBER[r.sumber]?.t ?? r.sumber}</span></td>
    </tr>
  );
}
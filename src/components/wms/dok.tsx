"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { ScanInput } from "./scan-input";
import { DOK, deltaDok } from "@/lib/wms";
import { simpanDok } from "@/server/actions/wms";
import { SubmitButton } from "@/components/ui/submit-button";

type Baris = { sku: string; nama: string; qty: number; rusak: number };

/** Form barang masuk / retur. Kolom "Rusak" (QC) untuk TERIMA & RETUR_JUAL: yang rusak tidak masuk stok. */
export function DokForm({ jenis, cabang }: { jenis: string; cabang: { id: string; label: string }[] }) {
  const d = DOK[jenis];
  const router = useRouter();
  const [b, setB] = useState(cabang[0]?.id ?? "");
  const [pihak, setPihak] = useState("");
  const [ref, setRef] = useState("");
  const [catatan, setCatatan] = useState("");
  const [rows, setRows] = useState<Baris[]>([]);
  const [epcs, setEpcs] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const qc = jenis !== "RETUR_BELI";

  const tambah = (x: { sku: string; nama: string }, epc?: string) => {
    if (epc) { if (epcs.has(epc)) return; setEpcs((s) => new Set(s).add(epc)); }
    setRows((rs) => {
      const i = rs.findIndex((r) => r.sku.toLowerCase() === x.sku.toLowerCase());
      return i < 0 ? [{ sku: x.sku, nama: x.nama, qty: 1, rusak: 0 }, ...rs] : rs.map((r, j) => (j === i ? { ...r, qty: r.qty + 1 } : r));
    });
  };
  const ubah = (r: Baris, k: "qty" | "rusak", v: string) => setRows((rs) => rs.map((x) => (x === r ? { ...x, [k]: Math.max(k === "qty" ? 1 : 0, Number(v) || 0) } : x)));
  const salah = rows.some((r) => r.rusak > r.qty);
  const simpan = () =>
    start(async () => {
      const r = await simpanDok({ jenis, branchId: b, pihak, ref, catatan, items: rows });
      setMsg({ ok: r.ok, text: r.message });
      if (r.ok || r.message.includes("tersimpan")) { setRows([]); setEpcs(new Set()); setRef(""); router.refresh(); }
    });
  const total = rows.reduce((n, r) => n + deltaDok(jenis, r.qty, r.rusak), 0);

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap gap-2 text-14">
        <select value={b} onChange={(e) => setB(e.target.value)} className="h-10 rounded-md border bg-background px-2">{cabang.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
        <input value={pihak} onChange={(e) => setPihak(e.target.value)} placeholder={d.pihak} className="h-10 min-w-36 flex-1 rounded-md border bg-background px-3" />
        <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder={d.ref} className="h-10 min-w-36 flex-1 rounded-md border bg-background px-3" />
        <input value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="Catatan" className="h-10 min-w-36 flex-1 rounded-md border bg-background px-3" />
      </div>
      <ScanInput onBarang={(x, epc) => tambah(x, epc)} disabled={busy} />
      {rows.length > 0 && (
        <table className="w-full text-14">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="py-2 font-normal">Barang</th><th className="py-2 text-right font-normal">Jumlah</th>{qc && <th className="py-2 text-right font-normal">Rusak (QC)</th>}<th className="py-2 text-right font-normal">Stok</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => {
              const dl = deltaDok(jenis, r.qty, r.rusak);
              return (
                <tr key={r.sku} className="border-b last:border-b-0">
                  <td className="py-2">{r.nama}<span className="block text-12 text-muted-foreground">{r.sku}</span></td>
                  <td className="py-2 text-right"><input type="number" min={1} value={r.qty} onChange={(e) => ubah(r, "qty", e.target.value)} className="h-9 w-20 rounded-md border bg-background px-2 text-right" /></td>
                  {qc && <td className="py-2 text-right"><input type="number" min={0} value={r.rusak} onChange={(e) => ubah(r, "rusak", e.target.value)} className={`h-9 w-20 rounded-md border bg-background px-2 text-right ${r.rusak > r.qty ? "border-destructive" : ""}`} /></td>}
                  <td className={`py-2 text-right font-semibold tabular-nums ${dl < 0 ? "text-destructive" : "text-emerald-600"}`}>{dl > 0 ? `+${dl}` : dl}</td>
                  <td className="py-2 pl-2 text-right"><button type="button" aria-label="Hapus" onClick={() => setRows((rs) => rs.filter((x) => x !== r))} className="text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {msg && <p className={`text-14 ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p>}
      <SubmitButton polos loading={!!busy} disabled={busy || !rows.length || salah || !b} onClick={simpan} className="h-10 rounded-md bg-primary px-4 text-14 font-medium text-primary-foreground disabled:opacity-50">
        Simpan {rows.length ? `(stok ${total > 0 ? "+" : ""}${total})` : ""}
      </SubmitButton>
    </div>
  );
}

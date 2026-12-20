"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { ScanInput } from "./scan-input";
import { batalTransfer, buatTransfer, kirimTransfer, terimaTransfer } from "@/server/actions/wms";
import { SubmitButton } from "@/components/ui/submit-button";

type Cabang = { id: string; label: string };
type Baris = { sku: string; nama: string; qty: number; stok: Record<string, number> };

/** Buat transfer baru: pilih asal & tujuan, scan barang (RFID 1 tag = +1). */
export function TransferBaru({ cabang }: { cabang: Cabang[] }) {
  const router = useRouter();
  const [dari, setDari] = useState(cabang[0]?.id ?? "");
  const [ke, setKe] = useState(cabang[1]?.id ?? "");
  const [catatan, setCatatan] = useState("");
  const [rows, setRows] = useState<Baris[]>([]);
  const [epcs, setEpcs] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();

  const tambah = (b: { sku: string; nama: string; stok: Record<string, number> }, epc?: string) => {
    if (epc) {
      if (epcs.has(epc)) return; // tag sama terbaca ulang
      setEpcs((s) => new Set(s).add(epc));
    }
    setRows((rs) => {
      const i = rs.findIndex((r) => r.sku.toLowerCase() === b.sku.toLowerCase());
      if (i < 0) return [{ sku: b.sku, nama: b.nama, qty: 1, stok: b.stok }, ...rs];
      return rs.map((r, j) => (j === i ? { ...r, qty: r.qty + 1 } : r));
    });
  };
  const simpan = (kirim: boolean) =>
    start(async () => {
      const r = await buatTransfer({ dariId: dari, keId: ke, catatan, kirim, items: rows.map((x) => ({ sku: x.sku, nama: x.nama, qty: x.qty })) });
      setMsg({ ok: r.ok, text: r.message });
      if (r.id) router.push(`/wms/transfer/${r.id}`);
    });
  const lebih = rows.filter((r) => r.qty > (r.stok[dari] ?? 0));

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap gap-2 text-14">
        <label className="flex items-center gap-2">Dari <select value={dari} onChange={(e) => setDari(e.target.value)} className="h-10 rounded-md border bg-background px-2">{cabang.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <label className="flex items-center gap-2">Ke <select value={ke} onChange={(e) => setKe(e.target.value)} className="h-10 rounded-md border bg-background px-2">{cabang.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <input value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="Catatan (opsional)" className="h-10 min-w-40 flex-1 rounded-md border bg-background px-3" />
      </div>
      <ScanInput onBarang={(b, epc) => tambah(b, epc)} disabled={busy} />
      {rows.length > 0 && (
        <table className="w-full text-14">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="py-2 font-normal">Barang</th><th className="py-2 text-right font-normal">Stok asal</th><th className="py-2 text-right font-normal">Qty</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.sku} className="border-b last:border-b-0">
                <td className="py-2">{r.nama}<span className="block text-12 text-muted-foreground">{r.sku}</span></td>
                <td className={`py-2 text-right tabular-nums ${r.qty > (r.stok[dari] ?? 0) ? "text-destructive" : "text-muted-foreground"}`}>{r.stok[dari] ?? 0}</td>
                <td className="py-2 text-right"><input type="number" min={1} value={r.qty} onChange={(e) => setRows((rs) => rs.map((x) => (x === r ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x)))} className="h-9 w-20 rounded-md border bg-background px-2 text-right" /></td>
                <td className="py-2 pl-2 text-right"><button type="button" aria-label="Hapus" onClick={() => setRows((rs) => rs.filter((x) => x !== r))} className="text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {lebih.length > 0 && <p className="text-12 text-warning">{lebih.length} barang melebihi stok sistem cabang asal. Tetap bisa dikirim (stok sistem jadi 0), cek fisiknya dulu.</p>}
      {msg && <p className={`text-14 ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p>}
      <div className="flex flex-wrap gap-2">
        <SubmitButton polos loading={!!busy} disabled={busy || !rows.length || dari === ke} onClick={() => simpan(true)} className="h-10 rounded-md bg-primary px-4 text-14 font-medium text-primary-foreground disabled:opacity-50">Kirim sekarang</SubmitButton>
        <SubmitButton polos loading={!!busy} disabled={busy || !rows.length || dari === ke} onClick={() => simpan(false)} className="h-10 rounded-md border px-4 text-14 font-medium disabled:opacity-50">Simpan draft</SubmitButton>
        {dari === ke && <span className="self-center text-12 text-destructive">Asal & tujuan harus beda.</span>}
      </div>
    </div>
  );
}

/** Aksi draft: kirim / batal. */
export function AksiDraft({ id }: { id: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const run = (f: (id: string) => Promise<{ ok: boolean; message: string }>) => start(async () => { const r = await f(id); setMsg(r.message); router.refresh(); });
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <SubmitButton polos loading={!!busy} disabled={busy} onClick={() => run(kirimTransfer)} className="h-10 rounded-md bg-primary px-4 text-14 font-medium text-primary-foreground disabled:opacity-50">Kirim (potong stok asal)</SubmitButton>
      <SubmitButton polos loading={!!busy} disabled={busy} onClick={() => run(batalTransfer)} className="h-10 rounded-md border px-4 text-14 disabled:opacity-50">Batalkan</SubmitButton>
      {msg && <span className="text-14">{msg}</span>}
    </div>
  );
}

/** Terima di cabang tujuan: scan barang (RFID dedupe) atau ketik qty. */
export function TerimaTransfer({ id, items }: { id: string; items: { id: string; sku: string; nama: string; qtyKirim: number }[] }) {
  const router = useRouter();
  const [qty, setQty] = useState<Record<string, number>>({});
  const [epcs, setEpcs] = useState<Set<string>>(new Set());
  const [luar, setLuar] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const scan = (b: { sku: string; nama: string }, epc?: string) => {
    if (epc) { if (epcs.has(epc)) return; setEpcs((s) => new Set(s).add(epc)); }
    const it = items.find((i) => i.sku.toLowerCase() === b.sku.toLowerCase());
    if (!it) return setLuar((l) => [...l, b.nama]);
    setQty((q) => ({ ...q, [it.id]: (q[it.id] ?? 0) + 1 }));
  };
  const beda = items.filter((i) => (qty[i.id] ?? 0) !== i.qtyKirim);
  const konfirmasi = () => {
    if (beda.length && !confirm(`${beda.length} barang jumlahnya beda dengan yang dikirim. Simpan sebagai SELISIH?`)) return;
    start(async () => { const r = await terimaTransfer(id, qty); setMsg({ ok: r.ok, text: r.message }); router.refresh(); });
  };
  return (
    <div className="space-y-3 rounded-lg border bg-card p-4 print:hidden">
      <p className="font-semibold">Terima barang</p>
      <ScanInput onBarang={scan} disabled={busy} />
      {luar.length > 0 && <p className="text-12 text-destructive">Tidak ada di transfer ini: {luar.join(", ")}</p>}
      <table className="w-full text-14">
        <thead><tr className="border-b text-left text-muted-foreground"><th className="py-2 font-normal">Barang</th><th className="py-2 text-right font-normal">Dikirim</th><th className="py-2 text-right font-normal">Diterima</th></tr></thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id} className="border-b last:border-b-0">
              <td className="py-2">{i.nama}<span className="block text-12 text-muted-foreground">{i.sku}</span></td>
              <td className="py-2 text-right tabular-nums">{i.qtyKirim}</td>
              <td className="py-2 text-right"><input type="number" min={0} value={qty[i.id] ?? 0} onChange={(e) => setQty((q) => ({ ...q, [i.id]: Math.max(0, Number(e.target.value) || 0) }))} className={`h-9 w-20 rounded-md border bg-background px-2 text-right ${(qty[i.id] ?? 0) !== i.qtyKirim ? "border-warning" : "border-emerald-500"}`} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setQty(Object.fromEntries(items.map((i) => [i.id, i.qtyKirim])))} className="h-10 rounded-md border px-4 text-14">Isi semua sesuai kiriman</button>
        <SubmitButton polos loading={!!busy} disabled={busy} onClick={konfirmasi} className="h-10 rounded-md bg-primary px-4 text-14 font-medium text-primary-foreground disabled:opacity-50">Konfirmasi terima</SubmitButton>
      </div>
      {msg && <p className={`text-14 ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p>}
    </div>
  );
}

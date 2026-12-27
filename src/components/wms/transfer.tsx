"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { ScanInput } from "./scan-input";
import { batalTransfer, buatTransfer, bukaDus, kirimTransfer, tahuTransfer, terimaTransfer, ulangAccurateTransfer } from "@/server/actions/wms";
import { compressImage } from "@/lib/image";
import { SubmitButton } from "@/components/ui/submit-button";

type Cabang = { id: string; label: string };
type Baris = { sku: string; nama: string; qty: number; diminta?: number; scan: number; epcs: string[]; stok: Record<string, number> };
type Awal = { dari?: string; ke?: string; mintaIds: string[]; items: { sku: string; nama: string; qty: number }[] };

/** Buat transfer baru: pilih asal & tujuan, scan barang (RFID 1 tag = +1). Dari Permintaan Barang: baris sudah terisi, scan untuk memastikan. */
export function TransferBaru({ cabang, awal }: { cabang: Cabang[]; awal?: Awal }) {
  const router = useRouter();
  const [dari, setDari] = useState(awal?.dari ?? cabang[0]?.id ?? "");
  const [ke, setKe] = useState(awal?.ke ?? cabang[1]?.id ?? "");
  const [catatan, setCatatan] = useState("");
  const [dus, setDus] = useState(1);
  const [kurir, setKurir] = useState("");
  const [ongkir, setOngkir] = useState("");
  const [rows, setRows] = useState<Baris[]>(() => (awal?.items ?? []).map((i) => ({ ...i, diminta: i.qty, scan: 0, epcs: [], stok: {} })));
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
      const tag = epc ? [epc] : [];
      if (i < 0) return [{ sku: b.sku, nama: b.nama, qty: 1, scan: 1, epcs: tag, stok: b.stok }, ...rs];
      // baris dari permintaan: qty awal = diminta; scan pertama mengganti hitungan jadi hasil scan
      return rs.map((r, j) => (j === i ? { ...r, stok: b.stok, scan: r.scan + 1, qty: r.diminta != null && r.scan === 0 ? 1 : r.qty + 1, epcs: [...r.epcs, ...tag] } : r));
    });
  };
  const simpan = (kirim: boolean) =>
    start(async () => {
      const r = await buatTransfer({ dariId: dari, keId: ke, catatan, kirim, dus, kurir, ongkir: Number(ongkir.replace(/\D/g, "")) || undefined, mintaIds: awal?.mintaIds, items: rows.map((x) => ({ sku: x.sku, nama: x.nama, qty: x.qty, epcs: x.epcs })) });
      setMsg({ ok: r.ok, text: r.message });
      if (r.id) router.push(`/wms/transfer/${r.id}`);
    });
  const lebih = rows.filter((r) => Object.keys(r.stok).length && r.qty > (r.stok[dari] ?? 0));
  const belumScan = rows.filter((r) => r.diminta != null && r.scan === 0);

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap gap-2 text-14">
        <label className="flex items-center gap-2">Dari <select value={dari} onChange={(e) => setDari(e.target.value)} className="h-10 rounded-md border bg-background px-2">{cabang.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <label className="flex items-center gap-2">Ke <select value={ke} onChange={(e) => setKe(e.target.value)} disabled={!!awal?.mintaIds.length} className="h-10 rounded-md border bg-background px-2">{cabang.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <input value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="Catatan (opsional)" className="h-10 min-w-40 flex-1 rounded-md border bg-background px-3" />
      </div>
      <div className="flex flex-wrap gap-2 text-14">
        <label className="flex items-center gap-2">Jumlah dus <input type="number" min={1} max={50} value={dus} onChange={(e) => setDus(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} className="h-10 w-20 rounded-md border bg-background px-2 text-right" /></label>
        <input value={kurir} onChange={(e) => setKurir(e.target.value)} placeholder="Dibawa siapa / kurir + resi" className="h-10 min-w-48 flex-1 rounded-md border bg-background px-3" />
        <input value={ongkir} onChange={(e) => setOngkir(e.target.value)} inputMode="numeric" placeholder="Ongkir (Rp)" className="h-10 w-36 rounded-md border bg-background px-3" />
      </div>
      <ScanInput onBarang={(b, epc) => tambah(b, epc)} disabled={busy} />
      {rows.length > 0 && (
        <table className="w-full text-14">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="py-2 font-normal">Barang</th><th className="py-2 text-right font-normal">Diminta</th><th className="py-2 text-right font-normal">Stok asal</th><th className="py-2 text-right font-normal">Qty kirim</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.sku} className="border-b last:border-b-0">
                <td className="py-2">{r.nama}<span className="block text-12 text-muted-foreground">{r.sku}{r.epcs.length ? ` · ${r.epcs.length} tag` : ""}{r.diminta != null && r.scan === 0 ? " · belum di-scan" : ""}</span></td>
                <td className="py-2 text-right tabular-nums text-muted-foreground">{r.diminta ?? "-"}</td>
                <td className={`py-2 text-right tabular-nums ${Object.keys(r.stok).length && r.qty > (r.stok[dari] ?? 0) ? "text-destructive" : "text-muted-foreground"}`}>{Object.keys(r.stok).length ? (r.stok[dari] ?? 0) : "-"}</td>
                <td className="py-2 text-right"><input type="number" min={1} value={r.qty} onChange={(e) => setRows((rs) => rs.map((x) => (x === r ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x)))} className="h-9 w-20 rounded-md border bg-background px-2 text-right" /></td>
                <td className="py-2 pl-2 text-right"><button type="button" aria-label="Hapus" onClick={() => setRows((rs) => rs.filter((x) => x !== r))} className="text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {belumScan.length > 0 && <p className="text-12 text-warning">{belumScan.length} barang permintaan belum di-scan. Scan fisiknya supaya yang dikirim pasti benar.</p>}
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
  // Hitungan disimpan di perangkat: aman kalau HP terkunci / halaman dimuat ulang saat cek dus satu per satu.
  const kunci = `trf-terima:${id}`;
  const [qty, setQty] = useState<Record<string, number>>({});
  const [epcs, setEpcs] = useState<Set<string>>(new Set());
  const [luar, setLuar] = useState<string[]>([]);
  const [muat, setMuat] = useState(false);
  useEffect(() => {
    // dibaca setelah tampil (localStorage tidak ada di server) — ditunda satu tick supaya tidak render beruntun
    void Promise.resolve().then(() => {
      try {
        const v = JSON.parse(localStorage.getItem(kunci) ?? "null") as { qty: Record<string, number>; epcs: string[] } | null;
        if (v) { setQty(v.qty); setEpcs(new Set(v.epcs)); }
      } catch { /* simpanan rusak → mulai dari nol */ }
      setMuat(true);
    });
  }, [kunci]);
  useEffect(() => { if (muat) localStorage.setItem(kunci, JSON.stringify({ qty, epcs: [...epcs] })); }, [muat, kunci, qty, epcs]);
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
    start(async () => { const r = await terimaTransfer(id, qty, [...epcs]); if (r.ok) localStorage.removeItem(kunci); setMsg({ ok: r.ok, text: r.message }); router.refresh(); });
  };
  return (
    <div id="terima" className="space-y-3 rounded-lg border bg-card p-4 print:hidden">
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

/** Tombol "Mengetahui" untuk kepala cabang (atau Boss/Admin). */
export function TombolTahu({ id }: { id: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <SubmitButton polos loading={!!busy} disabled={busy} onClick={() => start(async () => { const r = await tahuTransfer(id); setMsg({ ok: r.ok, text: r.message }); router.refresh(); })} className="h-10 rounded-md bg-primary px-4 text-14 font-medium text-primary-foreground disabled:opacity-50">Mengetahui</SubmitButton>
      {msg && <span className={`text-14 ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</span>}
    </div>
  );
}

/** Ulangi catat Accurate bila gagal. */
export function UlangAccurate({ id }: { id: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  return (
    <span className="inline-flex items-center gap-2 print:hidden">
      <button type="button" disabled={busy} onClick={() => start(async () => { const r = await ulangAccurateTransfer(id); setMsg(r.message); router.refresh(); })} className="h-8 rounded-md border px-3 text-12">{busy ? "Mengirim…" : "Ulangi ke Accurate"}</button>
      {msg && <span className="text-12">{msg}</span>}
    </span>
  );
}

/** Scan QR dus pertama kali: wajib foto dus sebelum dibuka, lalu lanjut cek isi. */
export function BukaDus({ id, dus, total }: { id: string; dus: number; total: number }) {
  const router = useRouter();
  const [foto, setFoto] = useState<File | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const kirim = () =>
    start(async () => {
      if (!foto) return;
      const blob = await compressImage(foto, 1600, 0.8);
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      const r = await bukaDus(id, dus, { base64: btoa(bin), mime: blob.type || "image/jpeg" });
      setMsg({ ok: r.ok, text: r.message });
      if (r.ok) router.push(`/wms/transfer/${id}#terima`);
    });
  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <p className="font-semibold">Dus {dus} dari {total}</p>
      <p className="text-14 text-muted-foreground">Foto dus <b>sebelum dibuka</b> (segel & lakban terlihat). Foto ini jadi bukti kalau ada barang kurang.</p>
      <input type="file" accept="image/*" capture="environment" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} className="text-14" />
      <SubmitButton polos loading={!!busy} disabled={busy || !foto} onClick={kirim} className="h-10 rounded-md bg-primary px-4 text-14 font-medium text-primary-foreground disabled:opacity-50">Simpan foto & buka dus</SubmitButton>
      {msg && <p className={`text-14 ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p>}
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { simpanJurnalManual } from "@/server/actions/akuntansi";
import { inputCls, tombolCls, tombolUtama } from "./ui";
import { SubmitButton } from "@/components/ui/submit-button";

type Akun = { kode: string; nama: string };
type Row = { akun: string; debit: string; kredit: string; ket: string };
const kosong = (): Row => ({ akun: "", debit: "", kredit: "", ket: "" });
const angka = (s: string) => Number(s.replace(/\./g, "").replace(",", ".")) || 0;

export function JurnalForm({ akun, hari }: { akun: Akun[]; hari: string }) {
  const [rows, setRows] = useState<Row[]>([kosong(), kosong()]);
  const [tanggal, setTanggal] = useState(hari);
  const [ket, setKet] = useState("");
  const [pesan, setPesan] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const d = rows.reduce((s, r) => s + angka(r.debit), 0);
  const k = rows.reduce((s, r) => s + angka(r.kredit), 0);
  const set = (i: number, p: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));

  const simpan = () =>
    start(async () => {
      const r = await simpanJurnalManual({ tanggal, ket, baris: rows.map((x) => ({ akun: x.akun, debit: angka(x.debit), kredit: angka(x.kredit), ket: x.ket || undefined })) });
      if (!r.ok) return setPesan({ ok: false, t: r.message ?? "Gagal" });
      setPesan({ ok: true, t: "Jurnal disimpan." });
      setRows([kosong(), kosong()]);
      setKet("");
      router.refresh();
    });

  return (
    <div className="space-y-3">
      <datalist id="ak-akun">{akun.map((a) => <option key={a.kode} value={a.kode}>{a.nama}</option>)}</datalist>
      <div className="flex flex-wrap gap-2">
        <input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} className={inputCls} />
        <input value={ket} onChange={(e) => setKet(e.target.value)} placeholder="Keterangan" className={`${inputCls} min-w-64 flex-1`} />
      </div>
      {rows.map((r, i) => (
        <div key={i} className="flex flex-wrap gap-2">
          <input list="ak-akun" value={r.akun} onChange={(e) => set(i, { akun: e.target.value.split(" ")[0] })} placeholder="Kode akun" className={`${inputCls} w-32`} />
          <span className="flex h-9 w-56 items-center truncate text-13 text-muted-foreground">{akun.find((a) => a.kode === r.akun)?.nama ?? ""}</span>
          <input inputMode="decimal" value={r.debit} onChange={(e) => set(i, { debit: e.target.value, kredit: "" })} placeholder="Debit" className={`${inputCls} w-36 text-right tabular-nums`} />
          <input inputMode="decimal" value={r.kredit} onChange={(e) => set(i, { kredit: e.target.value, debit: "" })} placeholder="Kredit" className={`${inputCls} w-36 text-right tabular-nums`} />
          <input value={r.ket} onChange={(e) => set(i, { ket: e.target.value })} placeholder="Catatan baris" className={`${inputCls} w-48`} />
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setRows((rs) => [...rs, kosong()])} className={tombolCls}>Tambah baris</button>
        <span className={`text-13 tabular-nums ${Math.abs(d - k) > 0.005 ? "text-red-600" : "text-muted-foreground"}`}>
          Debit {d.toLocaleString("id-ID")} · Kredit {k.toLocaleString("id-ID")}
        </span>
        <SubmitButton polos loading={!!pending} type="button" disabled={pending} onClick={simpan} className={`${tombolUtama} ml-auto`}>Simpan jurnal</SubmitButton>
      </div>
      {pesan && <p className={`text-14 ${pesan.ok ? "text-emerald-600" : "text-red-600"}`}>{pesan.t}</p>}
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { accKasbon, bayarReimburse, tolakReimburse } from "@/server/actions/klaim";
import { SubmitButton } from "@/components/ui/submit-button";

type Row = { id: string; jenis: string; bulan: number | null; nama: string; cabang: string; tanggal: string; jumlah: number; ket: string; fotoKey: string | null; status: string; catatan: string | null };
const rp = (n: number) => "Rp " + n.toLocaleString("id-ID");
const tgl = (t: string) => new Date(`${t}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const STATUS: Record<string, { label: string; dot: string }> = { PENDING: { label: "Menunggu", dot: "bg-amber-500" }, DISETUJUI: { label: "Dibayar", dot: "bg-success" }, DITOLAK: { label: "Ditolak", dot: "bg-destructive" } };

export function ReimburseList({ rows, rekening }: { rows: Row[]; rekening: { kode: string; nama: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [rek, setRek] = useState(rekening[0]?.kode ?? "");
  const [tanggal, setTanggal] = useState(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }));
  const jalan = (f: () => Promise<{ ok: boolean; message?: string }>) => start(async () => { const r = await f(); if (!r.ok) alert(r.message ?? "Gagal"); router.refresh(); });
  const menunggu = rows.filter((r) => r.status === "PENDING");

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2 text-12 text-muted-foreground">
        <label>Bayar dari<select value={rek} onChange={(e) => setRek(e.target.value)} className="mt-1 block h-9 rounded-lg border bg-background px-2 text-14 text-foreground">{rekening.map((r) => <option key={r.kode} value={r.kode}>{r.nama}</option>)}</select></label>
        <label>Tanggal bayar<Input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} className="mt-1 w-40" /></label>
        <span className="pb-2">{menunggu.length} menunggu · {rp(menunggu.reduce((n, r) => n + r.jumlah, 0))}</span>
      </div>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-14">
          <thead><tr className="border-b text-left text-12 text-muted-foreground">{["Tanggal", "Nama", "Keperluan", "Nota", "Jumlah", "Status", ""].map((h, i) => <th key={i} className={`px-4 py-3 font-normal ${i === 4 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="whitespace-nowrap px-4 py-3 tabular-nums">{tgl(r.tanggal)}</td>
                <td className="px-4 py-3">{r.nama} <span className="text-12 text-muted-foreground">· {r.cabang.replace(/^Tirtonic\s+/i, "")}</span></td>
                <td className="px-4 py-3 text-muted-foreground">{r.jenis === "KASBON" ? <b className="font-medium text-foreground">Kasbon {r.bulan}× gaji · </b> : null}{r.ket}{r.catatan ? ` · ${r.catatan}` : ""}</td>
                <td className="px-4 py-3">{r.fotoKey ? <a href={`/api/file?key=${encodeURIComponent(r.fotoKey)}`} target="_blank" rel="noopener" className="underline">Lihat</a> : "—"}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums">{rp(r.jumlah)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-12"><span className="inline-flex items-center gap-1.5"><span className={`h-1.5 w-1.5 rounded-full ${STATUS[r.status]?.dot}`} />{r.jenis === "KASBON" && r.status === "DISETUJUI" ? "Disetujui" : STATUS[r.status]?.label}</span></td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  {r.status === "PENDING" && (
                    <div className="flex justify-end gap-2">
                      {r.jenis === "KASBON" ? (
                        <SubmitButton loading={!!pending} size="sm" disabled={pending} onClick={() => confirm(`Setujui kasbon ${rp(r.jumlah)} untuk ${r.nama}? Dipotong ${rp(Math.ceil(r.jumlah / (r.bulan || 1)))} per gaji.`) && jalan(() => accKasbon(r.id))}>Setujui</SubmitButton>
                      ) : (
                        <SubmitButton loading={!!pending} size="sm" disabled={pending || !rek} onClick={() => confirm(`Bayar ${rp(r.jumlah)} ke ${r.nama} dari ${rekening.find((x) => x.kode === rek)?.nama}?`) && jalan(() => bayarReimburse(r.id, rek, tanggal))}>Bayar</SubmitButton>
                      )}
                      <SubmitButton loading={!!pending} size="sm" variant="ghost" disabled={pending} onClick={() => { const c = prompt("Alasan ditolak?"); if (c !== null) jalan(() => tolakReimburse(r.id, c)); }}>Tolak</SubmitButton>
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={7} className="px-4 py-6 text-center text-muted-foreground">Belum ada pengajuan</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

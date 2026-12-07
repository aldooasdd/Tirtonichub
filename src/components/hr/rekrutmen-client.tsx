"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { POSISI_LABEL, STATUS_PELAMAR, JALUR_LABEL, type Pelamar } from "@/lib/rekrutmen";

const tgl = (s: string) => new Date(s).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });

export const SARAN_WARNA: Record<string, string> = {
  "Prioritas interview": "bg-emerald-100 text-emerald-800",
  "Interview bila kuota ada": "bg-amber-100 text-amber-800",
  "Talent pool": "bg-neutral-100 text-neutral-600",
};
export const STATUS_WARNA: Record<string, string> = {
  BARU: "bg-sky-100 text-sky-800",
  DISELEKSI: "bg-violet-100 text-violet-800",
  INTERVIEW: "bg-amber-100 text-amber-800",
  DITERIMA: "bg-emerald-100 text-emerald-800",
  DITOLAK: "bg-neutral-100 text-neutral-500",
};

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`rounded-full px-3 py-1.5 text-14 transition ${on ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
      {children}
    </button>
  );
}

export function RekrutmenClient({ rows, error }: { rows: Pelamar[]; error: string | null }) {
  const [posisi, setPosisi] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");

  const tampil = useMemo(
    () =>
      rows
        .filter((r) => (!posisi || r.posisi === posisi) && (!status || r.status === status) && (!q || `${r.nama} ${r.telepon} ${r.email}`.toLowerCase().includes(q.toLowerCase())))
        .sort((a, b) => (b.ai?.skor[0]?.nilai ?? b.skor?.pct ?? -1) - (a.ai?.skor[0]?.nilai ?? a.skor?.pct ?? -1) || b.createdAt.localeCompare(a.createdAt)),
    [rows, posisi, status, q],
  );
  const hitung = (k: string, v: string) => rows.filter((r) => (r as Record<string, unknown>)[k] === v).length;

  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-24 font-semibold">Rekrutmen</h1>
          <Link href="/hr/rekrutmen/lowongan" className="rounded-md border px-3 py-1.5 text-14 font-medium hover:bg-muted">Kelola lowongan</Link>
        </div>
        <p className="text-14 text-muted-foreground">Pelamar dari tirtonic.com/career. Skor AI = kecocokan karakter dengan posisi (0–100), dari assessment pilihan situasi tanpa jawaban benar. Pelamar lama: skor % bank soal.</p>
      </div>
      {error && <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-14 text-destructive">Gagal memuat pelamar: {error}</p>}

      <div className="flex flex-wrap gap-1.5">
        <Pill on={!posisi} onClick={() => setPosisi("")}>Semua posisi</Pill>
        {Object.entries({ ...POSISI_LABEL, ...Object.fromEntries(rows.filter((r) => r.judul).map((r) => [r.posisi, r.judul!])) }).map(([k, l]) => <Pill key={k} on={posisi === k} onClick={() => setPosisi(k)}>{l} <span className="tabular-nums opacity-60">{hitung("posisi", k)}</span></Pill>)}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          <Pill on={!status} onClick={() => setStatus("")}>Semua status</Pill>
          {STATUS_PELAMAR.map((s) => <Pill key={s} on={status === s} onClick={() => setStatus(s)}>{s.charAt(0) + s.slice(1).toLowerCase()} <span className="tabular-nums opacity-60">{hitung("status", s)}</span></Pill>)}
        </div>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama / nomor / email" className="sm:w-64" />
      </div>

      <div className="divide-y rounded-lg border bg-card">
        {tampil.map((r) => (
          <Link key={r.id} href={`/hr/rekrutmen/${r.id}`} className="flex items-center gap-4 p-4 transition hover:bg-muted/50">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{r.nama}</p>
              <p className="truncate text-14 text-muted-foreground">{r.judul ?? POSISI_LABEL[r.posisi] ?? r.posisi} · {r.cabang} · {tgl(r.createdAt)}</p>
            </div>
            <div className="hidden text-right sm:block">
              {r.ai ? (
                <>
                  <p className="text-18 font-semibold tabular-nums">{r.ai.skor[0]?.nilai ?? 0}<span className="text-12 font-normal text-muted-foreground">/100</span></p>
                  <p className="text-12 text-muted-foreground">AI: {JALUR_LABEL[r.ai.rekomendasi] ?? r.ai.rekomendasi}</p>
                </>
              ) : r.skor ? (
                <>
                  <p className="text-18 font-semibold tabular-nums">{r.skor.pct}%{!r.skor.lengkap && <span className="ml-1 text-12 font-normal text-muted-foreground">sementara</span>}</p>
                  <span className={`rounded-full px-2 py-0.5 text-12 ${SARAN_WARNA[r.skor.saran] ?? ""}`}>{r.skor.saran}</span>
                </>
              ) : (
                <p className="text-14 text-muted-foreground">{r.tesSelesai === false ? "Tes belum selesai" : r.karakter ? "Menunggu analisis AI" : "Tanpa tes"}</p>
              )}
            </div>
            <span className={`shrink-0 rounded-full px-2.5 py-1 text-12 font-medium ${STATUS_WARNA[r.status] ?? ""}`}>{r.status}</span>
          </Link>
        ))}
        {!tampil.length && !error && <p className="py-10 text-center text-muted-foreground">Belum ada pelamar.</p>}
      </div>
    </div>
  );
}

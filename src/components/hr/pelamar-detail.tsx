"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { POSISI_LABEL, STATUS_PELAMAR, type Pelamar, type Rincian } from "@/lib/rekrutmen";
import { ubahPelamar, hapusPelamar } from "@/server/actions/rekrutmen";
import { SARAN_WARNA, STATUS_WARNA } from "./rekrutmen-client";

const BAGIAN: Record<string, string> = { A: "A. Situasi kerja", B: "B. Hitungan dasar", C: "C. Pengetahuan tenis (nilai tambah)", D: "D. Soal khusus posisi", E: "E. Gaya kerja (bahan interview)" };
const waktu = (s: string | null) => (s ? new Date(s).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "–");

export function PelamarDetail({ p, cvUrl, rincian }: { p: Pelamar; cvUrl: string | null; rincian: Rincian[] | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [catatan, setCatatan] = useState(p.catatan ?? "");
  const [nilai, setNilai] = useState<Record<string, number>>(p.nilaiIsian ?? {});

  const simpan = (patch: Parameters<typeof ubahPelamar>[1]) =>
    start(async () => {
      const r = await ubahPelamar(p.id, patch);
      if (!r.ok) alert(r.message);
      router.refresh();
    });
  const hapus = () => {
    if (!confirm(`Hapus semua data ${p.nama} termasuk CV? Tidak bisa dibatalkan.`)) return;
    start(async () => {
      const r = await hapusPelamar(p.id);
      if (!r.ok) return alert(r.message);
      router.push("/hr/rekrutmen");
    });
  };

  const menit = p.mulaiAt && p.selesaiAt ? Math.round((+new Date(p.selesaiAt) - +new Date(p.mulaiAt)) / 60_000) : null;
  const isian = rincian?.filter((r) => r.isian) ?? [];

  return (
    <div className="space-y-5">
      <Link href="/hr/rekrutmen" className="text-14 text-muted-foreground hover:text-foreground">← Rekrutmen</Link>

      <div className="flex flex-col gap-4 rounded-lg border bg-card p-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-24 font-semibold">{p.nama}</h1>
          <p className="text-14 text-muted-foreground">{POSISI_LABEL[p.posisi] ?? p.posisi} · {p.cabang} · melamar {waktu(p.createdAt)}</p>
          <p className="text-14">
            <a href={`https://wa.me/${p.telepon}`} target="_blank" rel="noreferrer" className="underline underline-offset-4">+{p.telepon}</a>
            {" · "}
            <a href={`mailto:${p.email}`} className="underline underline-offset-4">{p.email}</a>
          </p>
          {p.pesan && <p className="pt-1 text-14">Minat: {p.pesan}</p>}
          <div className="flex flex-wrap gap-2 pt-2">
            {cvUrl && <Button asChild size="sm"><a href={cvUrl} target="_blank" rel="noreferrer">Buka CV</a></Button>}
            {p.portofolio && <Button asChild size="sm" variant="outline"><a href={p.portofolio} target="_blank" rel="noreferrer">Portofolio</a></Button>}
          </div>
        </div>
        {p.skor && (
          <div className="shrink-0 rounded-lg bg-muted/60 p-4 sm:w-60">
            <p className="text-12 text-muted-foreground">Skor A + B + D</p>
            <p className="text-24 font-semibold tabular-nums">{p.skor.pct}%</p>
            <span className={`rounded-full px-2 py-0.5 text-12 ${SARAN_WARNA[p.skor.saran] ?? ""}`}>{p.skor.saran}</span>
            {!p.skor.lengkap && <p className="mt-2 text-12 text-amber-700">Sementara: {p.skor.isian.length} isian belum dinilai (dihitung 0).</p>}
            <dl className="mt-3 space-y-1 text-12 text-muted-foreground">
              {p.skor.tenis.total > 0 && <div className="flex justify-between"><dt>Pengetahuan tenis</dt><dd className="tabular-nums">{p.skor.tenis.benar}/{p.skor.tenis.total}</dd></div>}
              {p.skor.gaya != null && <div className="flex justify-between"><dt>Gaya kerja (rata-rata)</dt><dd className="tabular-nums">{p.skor.gaya} / 5</dd></div>}
              {menit != null && <div className="flex justify-between"><dt>Durasi tes</dt><dd className="tabular-nums">{menit} menit</dd></div>}
            </dl>
          </div>
        )}
        {p.tesSelesai === false && <p className="rounded-lg bg-amber-50 p-4 text-14 text-amber-800">Pelamar belum menyelesaikan assessment.</p>}
      </div>

      <section className="space-y-2 rounded-lg border bg-card p-5">
        <h2 className="font-semibold">Status</h2>
        <div className="flex flex-wrap gap-1.5">
          {STATUS_PELAMAR.map((s) => (
            <button key={s} type="button" disabled={pending} onClick={() => simpan({ status: s })} className={`rounded-full px-3 py-1.5 text-14 font-medium transition ${p.status === s ? STATUS_WARNA[s] + " ring-2 ring-foreground/20" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
              {s.charAt(0) + s.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
        <Textarea value={catatan} onChange={(e) => setCatatan(e.target.value)} rows={3} placeholder="Catatan HR (hasil interview, dll.)" className="mt-2" />
        <Button size="sm" variant="outline" disabled={pending || catatan === (p.catatan ?? "")} onClick={() => simpan({ catatan })}>Simpan catatan</Button>
      </section>

      {isian.length > 0 && (
        <section className="space-y-4 rounded-lg border bg-card p-5">
          <h2 className="font-semibold">Nilai isian (0–3)</h2>
          {isian.map((r) => (
            <div key={r.id} className="space-y-2 border-t pt-4 first:border-0 first:pt-0">
              <p className="text-14 font-medium">{r.q}</p>
              <p className="whitespace-pre-wrap rounded-md bg-muted/60 p-3 text-14">{r.jawab ? String(r.jawab) : <span className="text-muted-foreground">Tidak dijawab</span>}</p>
              {r.panduan && <p className="text-12 text-muted-foreground">Panduan: {r.panduan}</p>}
              <div className="flex gap-1.5">
                {[0, 1, 2, 3].map((n) => (
                  <button key={n} type="button" onClick={() => setNilai((x) => ({ ...x, [r.id]: n }))} className={`h-9 w-9 rounded-md text-14 font-semibold tabular-nums ${nilai[r.id] === n ? "bg-foreground text-background" : "bg-muted"}`}>{n}</button>
                ))}
              </div>
            </div>
          ))}
          <Button size="sm" disabled={pending} onClick={() => simpan({ nilaiIsian: nilai })}>Simpan nilai</Button>
        </section>
      )}

      {rincian && (
        <section className="rounded-lg border bg-card p-5">
          <h2 className="mb-3 font-semibold">Rincian jawaban</h2>
          {Object.keys(BAGIAN).map((b) => {
            const rs = rincian.filter((r) => r.bagian === b && !r.isian);
            if (!rs.length) return null;
            const dapat = rs.reduce((s, r) => s + (r.poin ?? 0), 0);
            const max = rs.reduce((s, r) => s + (r.max ?? 0), 0);
            return (
              <details key={b} className="border-t py-3 first:border-0">
                <summary className="flex cursor-pointer justify-between text-14 font-medium">
                  <span>{BAGIAN[b]}</span>
                  {b !== "E" && <span className="tabular-nums text-muted-foreground">{dapat}/{max}</span>}
                </summary>
                <ol className="mt-3 space-y-3">
                  {rs.map((r) => (
                    <li key={r.id} className="text-14">
                      <p>{r.q}{r.balik && <span className="text-12 text-muted-foreground"> (pernyataan terbalik)</span>}</p>
                      {b === "E" ? (
                        <p className="text-muted-foreground">Jawaban: <span className="tabular-nums text-foreground">{r.jawab ?? "–"}</span> / 5</p>
                      ) : (
                        <p className={r.poin === r.max ? "text-emerald-700" : "text-red-700"}>
                          {r.jawab ? `${r.jawab}. ${r.opsi?.[String(r.jawab)] ?? ""}` : "Tidak dijawab"} · {r.poin}/{r.max}
                          {r.poin !== r.max && r.kunci && <span className="text-muted-foreground"> · kunci {r.kunci}. {r.opsi?.[r.kunci]}</span>}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              </details>
            );
          })}
        </section>
      )}

      <div className="flex items-center justify-between rounded-lg border border-destructive/20 p-4">
        <p className="text-14 text-muted-foreground">Hapus data pelamar dan CV (permintaan pelamar atau sudah lewat 12 bulan).</p>
        <Button size="sm" variant="destructive" disabled={pending} onClick={hapus}>Hapus data</Button>
      </div>
    </div>
  );
}

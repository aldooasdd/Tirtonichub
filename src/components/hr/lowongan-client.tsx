"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CABANG_WEB, JALUR_LABEL, type Lowongan } from "@/lib/rekrutmen";
import { simpanLowongan } from "@/server/actions/rekrutmen";
import { SubmitButton } from "@/components/ui/submit-button";

const KOSONG: Lowongan = { slug: "", jalur: "sales", judul: "", divisi: "", tipe: "Penuh waktu", cabang: [...CABANG_WEB], intro: "", tugas: [], syarat: [], plus: [], portofolio: false, batas: "", aktif: true, urut: 0, kuota: null };
const baris = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
const Label = ({ t, children, hint }: { t: string; children: React.ReactNode; hint?: string }) => (
  <label className="block space-y-1">
    <span className="text-14 font-medium">{t}</span>
    {children}
    {hint && <span className="block text-12 text-muted-foreground">{hint}</span>}
  </label>
);

function Form({ awal, tutup }: { awal: Lowongan; tutup: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [l, setL] = useState({ ...awal, tugas: awal.tugas.join("\n"), syarat: awal.syarat.join("\n"), plus: awal.plus.join("\n"), batas: awal.batas ?? "" });
  const set = (k: keyof typeof l, v: unknown) => setL((x) => ({ ...x, [k]: v }));
  const simpan = () =>
    start(async () => {
      const r = await simpanLowongan({ ...l, slug: l.slug || undefined, tugas: baris(l.tugas), syarat: baris(l.syarat), plus: baris(l.plus) });
      if (!r.ok) return alert(r.message);
      tutup();
      router.refresh();
    });

  return (
    <div className="space-y-4 rounded-lg border bg-card p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Label t="Judul posisi"><Input value={l.judul} onChange={(e) => set("judul", e.target.value)} placeholder="Sales Associate" /></Label>
        <Label t="Jenis assessment" hint="Set soal tes yang dikerjakan pelamar.">
          <select value={l.jalur} onChange={(e) => set("jalur", e.target.value)} className="h-9 w-full rounded-md border bg-transparent px-3 text-14">
            {Object.entries(JALUR_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Label>
        <Label t="Divisi"><Input value={l.divisi} onChange={(e) => set("divisi", e.target.value)} placeholder="Sales" /></Label>
        <Label t="Tipe"><Input value={l.tipe} onChange={(e) => set("tipe", e.target.value)} placeholder="Penuh waktu" /></Label>
        <Label t="Batas lamar" hint="Kosongkan = sampai posisi terisi.">
          <Input type="date" value={l.batas} onChange={(e) => set("batas", e.target.value)} />
        </Label>
        <Label t="Kuota pelamar" hint="Kosongkan = tanpa batas. Penuh → tombol Lamar di website mati.">
          <Input type="number" min={1} value={l.kuota ?? ""} onChange={(e) => set("kuota", e.target.value ? Number(e.target.value) : null)} placeholder="Tanpa batas" />
        </Label>
        <Label t="Urutan tampil" hint="Angka kecil tampil duluan."><Input type="number" value={l.urut} onChange={(e) => set("urut", Number(e.target.value))} /></Label>
      </div>
      <div className="space-y-1">
        <span className="text-14 font-medium">Cabang penempatan</span>
        <div className="flex flex-wrap gap-4">
          {CABANG_WEB.map((c) => (
            <label key={c} className="flex items-center gap-2 text-14">
              <input type="checkbox" checked={l.cabang.includes(c)} onChange={(e) => set("cabang", e.target.checked ? [...l.cabang, c] : l.cabang.filter((x) => x !== c))} />
              {c}
            </label>
          ))}
        </div>
      </div>
      <Label t="Deskripsi singkat"><Textarea value={l.intro} onChange={(e) => set("intro", e.target.value)} rows={3} /></Label>
      <div className="grid gap-4 lg:grid-cols-3">
        <Label t="Tugas" hint="Satu poin per baris."><Textarea value={l.tugas} onChange={(e) => set("tugas", e.target.value)} rows={6} /></Label>
        <Label t="Persyaratan" hint="Satu poin per baris."><Textarea value={l.syarat} onChange={(e) => set("syarat", e.target.value)} rows={6} /></Label>
        <Label t="Nilai tambah" hint="Opsional, satu poin per baris."><Textarea value={l.plus} onChange={(e) => set("plus", e.target.value)} rows={6} /></Label>
      </div>
      <div className="flex flex-wrap gap-6 text-14">
        <label className="flex items-center gap-2"><input type="checkbox" checked={!!l.portofolio} onChange={(e) => set("portofolio", e.target.checked)} />Minta portofolio PDF (opsional bagi pelamar)</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={l.aktif} onChange={(e) => set("aktif", e.target.checked)} />Tampil di website</label>
      </div>
      <div className="flex gap-2">
        <SubmitButton loading={!!pending} disabled={pending} onClick={simpan}>Simpan</SubmitButton>
        <Button variant="outline" disabled={pending} onClick={tutup}>Batal</Button>
      </div>
    </div>
  );
}

const tglBatas = (b?: string) => (b ? new Date(b + "T00:00:00+07:00").toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "sampai terisi");

export function LowonganClient({ rows, error }: { rows: Lowongan[]; error: string | null }) {
  const [edit, setEdit] = useState<string | null>(null); // slug, "baru", atau null

  return (
    <div className="space-y-4">
      <div>
        <Link href="/hr/rekrutmen" className="text-14 text-muted-foreground hover:underline">← Rekrutmen</Link>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-24 font-semibold">Lowongan</h1>
          {edit !== "baru" && <Button onClick={() => setEdit("baru")}>Tambah lowongan</Button>}
        </div>
        <p className="text-14 text-muted-foreground">Yang diisi di sini tampil di tirtonic.com/career. Lowongan tidak dihapus, cukup matikan &quot;Tampil di website&quot;.</p>
      </div>
      {error && <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-14 text-destructive">Gagal memuat lowongan: {error}</p>}
      {edit === "baru" && <Form awal={KOSONG} tutup={() => setEdit(null)} />}

      <div className="space-y-3">
        {rows.map((l) =>
          edit === l.slug ? (
            <Form key={l.slug} awal={l} tutup={() => setEdit(null)} />
          ) : (
            <div key={l.slug} className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4 ${l.aktif ? "" : "opacity-60"}`}>
              <div className="min-w-0">
                <p className="font-medium">{l.judul} {!l.aktif && <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-12">Tidak tampil</span>}</p>
                <p className="text-14 text-muted-foreground">{l.divisi} · {l.tipe} · {l.cabang.join(", ")} · batas {tglBatas(l.batas)} · pelamar {l.pelamar ?? 0}{l.kuota != null ? `/${l.kuota}` : ""}{l.kuota != null && (l.pelamar ?? 0) >= l.kuota ? " (penuh)" : ""} · tes {JALUR_LABEL[l.jalur] ?? l.jalur}</p>
              </div>
              <div className="flex gap-2">
                <a href={`https://www.tirtonic.com/career/${l.slug}`} target="_blank" rel="noreferrer" className="rounded-md px-3 py-1.5 text-14 text-muted-foreground hover:bg-muted">Lihat</a>
                <Button size="sm" variant="outline" onClick={() => setEdit(l.slug)}>Ubah</Button>
              </div>
            </div>
          ),
        )}
      </div>
    </div>
  );
}

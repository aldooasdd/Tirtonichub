"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PTKP, bonusVideo, rupiah, STATUS_LABEL, upahTetap, type Aturan, type Baris, type Hasil, type Input as SlipInput, type Tunjangan } from "@/lib/payroll";
import {
  buatPeriode, hitungUlang, ubahSlip, ubahStatusPeriode, hapusPeriode, kirimSlip, cariBarang, simpanTarget,
  simpanProfil, tambahKasbon, hapusKasbon, simpanAturan, type ProfilInput,
} from "@/server/actions/payroll";
import { SubmitButton } from "@/components/ui/submit-button";

const sel = "h-9 rounded-md border bg-background px-2 text-14";
const angka = (v: string) => Number(v.replace(/\D/g, "")) || 0;

/** Jalankan server action, tampilkan pesan gagal, segarkan halaman. */
function useAksi() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const jalan = (f: () => Promise<{ ok: boolean; message?: string; id?: string }>, after?: (id?: string) => void) =>
    start(async () => {
      const r = await f();
      if (r.message) alert(r.message);
      if (!r.ok) return;
      if (after) after(r.id);
      else router.refresh();
    });
  return { pending, jalan, router };
}

// ---------- Gaji & THR ----------

export function PeriodeBaru() {
  const { pending, jalan, router } = useAksi();
  const [bulan, setBulan] = useState(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }).slice(0, 7));
  const [jenis, setJenis] = useState<"GAJI" | "THR">("GAJI");
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-card p-4">
      <label className="text-12 text-muted-foreground">
        Bulan
        <Input type="month" value={bulan} onChange={(e) => setBulan(e.target.value)} className="mt-1 w-44" />
      </label>
      <label className="text-12 text-muted-foreground">
        Jenis
        <select value={jenis} onChange={(e) => setJenis(e.target.value as "GAJI" | "THR")} className={`${sel} mt-1 block`}>
          <option value="GAJI">Gaji bulanan</option>
          <option value="THR">THR</option>
        </select>
      </label>
      <SubmitButton loading={!!pending} disabled={pending} onClick={() => jalan(() => buatPeriode(bulan, jenis), (id) => router.push(`/payroll/${id}`))}>
        Hitung {jenis === "THR" ? "THR" : "gaji"}
      </SubmitButton>
    </div>
  );
}

type Slip = { id: string; nama: string; cabang: string; input: SlipInput; rincian: Hasil; neto: number; terkirim: boolean; bank: string; noRek: string; atasNama: string };

export function PeriodeDetail({ periode, slips, rekening }: { periode: { id: string; judul: string; rentang: string; jenis: string; status: string }; slips: Slip[]; rekening: { kode: string; nama: string }[] }) {
  const { pending, jalan, router } = useAksi();
  const [rek, setRek] = useState(rekening[0]?.kode ?? "");
  const [tglBayar, setTglBayar] = useState(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }));
  const [buka, setBuka] = useState<string | null>(null);
  const draft = periode.status === "DRAFT";
  const total = slips.reduce((t, s) => t + s.neto, 0);
  const beban = slips.reduce((t, s) => t + s.rincian.perusahaan.reduce((x, b) => x + b.nominal, 0), 0);
  const csv = () => {
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const isi = [["Nama", "Cabang", "Bank", "No Rekening", "Atas Nama", "Jumlah"], ...slips.map((s) => [s.nama, s.cabang, s.bank, s.noRek, s.atasNama, s.neto])].map((r) => r.map(q).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + isi], { type: "text/csv" }));
    a.download = `transfer-${periode.judul.toLowerCase().replace(/\s+/g, "-")}.csv`;
    a.click();
  };
  const tanpaRek = slips.filter((s) => !s.noRek).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-24 font-semibold">{periode.judul}</h1>
          <p className="text-14 text-muted-foreground">
            {periode.rentang && `${periode.rentang} · `}
            {slips.length} karyawan · <b>{STATUS_LABEL[periode.status]}</b>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {draft && (
            <>
              <SubmitButton loading={!!pending} variant="outline" disabled={pending} onClick={() => jalan(() => hitungUlang(periode.id))}>Hitung ulang dari absen</SubmitButton>
              <SubmitButton loading={!!pending} disabled={pending} onClick={() => confirm("Finalkan? Cicilan kasbon akan dipotong dari sisa kasbon.") && jalan(() => ubahStatusPeriode(periode.id, "FINAL"))}>Finalkan</SubmitButton>
              <SubmitButton loading={!!pending} variant="ghost" disabled={pending} onClick={() => confirm("Hapus periode draft ini?") && jalan(() => hapusPeriode(periode.id), () => router.push("/payroll"))}>Hapus</SubmitButton>
            </>
          )}
          {!draft && (
            <>
              <SubmitButton loading={!!pending} variant="outline" disabled={pending} onClick={() => confirm(`Kirim slip ke WA ${slips.length} karyawan?`) && jalan(() => kirimSlip(periode.id))}>Kirim semua slip WA</SubmitButton>
              <Button variant="outline" onClick={csv}>Unduh CSV transfer</Button>
            </>
          )}
          {periode.status === "FINAL" && (
            <>
              <select value={rek} onChange={(e) => setRek(e.target.value)} className={sel} aria-label="Bayar dari rekening">
                {rekening.map((r) => <option key={r.kode} value={r.kode}>{r.nama}</option>)}
              </select>
              <Input type="date" value={tglBayar} onChange={(e) => setTglBayar(e.target.value)} className="w-40" aria-label="Tanggal bayar" />
              <SubmitButton loading={!!pending} disabled={pending || !rek} onClick={() => confirm(`Tandai dibayar ${rupiah(total)} dari ${rekening.find((r) => r.kode === rek)?.nama}? Saldo rekening di Kas & Bank berkurang.`) && jalan(() => ubahStatusPeriode(periode.id, "DIBAYAR", { rekening: rek, tanggal: tglBayar }))}>Tandai dibayar</SubmitButton>
              <SubmitButton loading={!!pending} variant="ghost" disabled={pending} onClick={() => confirm("Buka lagi jadi Draft? Cicilan kasbon dikembalikan.") && jalan(() => ubahStatusPeriode(periode.id, "DRAFT"))}>Buka lagi</SubmitButton>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border bg-card p-4"><p className="text-12 text-muted-foreground">Total ditransfer ke karyawan</p><p className="text-20 font-semibold tabular-nums">{rupiah(total)}</p></div>
        <div className="rounded-lg border bg-card p-4"><p className="text-12 text-muted-foreground">Beban perusahaan (BPJS, PPh ditanggung)</p><p className="text-20 font-semibold tabular-nums">{rupiah(beban)}</p></div>
        <div className="rounded-lg border bg-card p-4"><p className="text-12 text-muted-foreground">Total biaya gaji</p><p className="text-20 font-semibold tabular-nums">{rupiah(total + slips.reduce((t, s) => t + s.rincian.totalPotongan, 0) + beban)}</p></div>
      </div>
      {tanpaRek > 0 && <p className="text-12 text-amber-600">{tanpaRek} karyawan belum punya nomor rekening (isi di Data Gaji Karyawan).</p>}
      {draft && <p className="text-12 text-muted-foreground">Klik nama untuk melihat rincian, isi lembur, bonus, atau potongan lain. Hitung ulang mengambil absen terbaru; lembur & isian manual tetap.</p>}

      <div className="divide-y rounded-lg border bg-card">
        {!slips.length && <p className="p-6 text-center text-14 text-muted-foreground">Belum ada karyawan dengan data gaji.</p>}
        {slips.map((s) => (
          <div key={s.id}>
            <button onClick={() => setBuka(buka === s.id ? null : s.id)} className="flex w-full items-center justify-between gap-3 p-3 text-left hover:bg-muted">
              <span className="min-w-0">
                <b>{s.nama}</b> {s.terkirim && <span className="text-12 text-emerald-600">· slip terkirim</span>}
                <span className="block text-12 text-muted-foreground">
                  {s.cabang}
                  {periode.jenis === "GAJI" && ` · hadir ${s.input.hadir} · alpa ${s.input.alpa} · telat ${s.input.telatMenit} mnt`}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <b className="tabular-nums">{rupiah(s.neto)}</b>
                <span className="block text-12 text-muted-foreground tabular-nums">kotor {rupiah(s.rincian.bruto)}</span>
              </span>
            </button>
            {buka === s.id && <SlipRincian s={s} draft={draft} jenis={periode.jenis} periodeId={periode.id} />}
          </div>
        ))}
      </div>
    </div>
  );
}

function Daftar({ judul, b, muted }: { judul: string; b: Baris[]; muted?: boolean }) {
  if (!b.length) return null;
  return (
    <div className={muted ? "text-muted-foreground" : ""}>
      <p className="mb-1 text-12 font-semibold">{judul}</p>
      {b.map((x, i) => (
        <div key={i} className="flex justify-between gap-3 text-14"><span>{x.nama}</span><span className="tabular-nums">{rupiah(x.nominal)}</span></div>
      ))}
    </div>
  );
}

function SlipRincian({ s, draft, jenis, periodeId }: { s: Slip; draft: boolean; jenis: string; periodeId: string }) {
  const { pending, jalan } = useAksi();
  const [lembur, setLembur] = useState(s.input.lemburHari?.length ? s.input.lemburHari.join(", ") : String(s.input.lemburJam || ""));
  const [kpi, setKpi] = useState((s.input.kpiVideo ?? []).join(", "));
  const kpiVideo = kpi.split(/[,;\s]+/).map(Number).filter((k) => k > 0);
  const [cari, setCari] = useState("");
  const [hasil, setHasil] = useState<{ nama: string; harga: number }[]>([]);
  const lemburHari = lembur.split(/[,;\s]+/).map((x) => Number(x.replace(",", "."))).filter((h) => h > 0);
  const [manual, setManual] = useState<Baris[]>(s.input.manual);
  const ubah = (i: number, p: Partial<Baris>) => setManual(manual.map((m, k) => (k === i ? { ...m, ...p } : m)));
  return (
    <div className="grid gap-4 border-t bg-muted/30 p-4 md:grid-cols-2">
      <div className="space-y-3">
        <Daftar judul="Pendapatan" b={s.rincian.pendapatan} />
        <Daftar judul="Potongan" b={s.rincian.potongan} />
        <div className="flex justify-between border-t pt-2 font-semibold"><span>Diterima</span><span className="tabular-nums">{rupiah(s.neto)}</span></div>
        <Daftar judul="Ditanggung perusahaan (tidak dipotong dari gaji)" b={s.rincian.perusahaan} muted />
      </div>
      <div className="space-y-3">
        {draft ? (
          <>
            {jenis === "GAJI" && (
              <label className="block text-12 text-muted-foreground">
                Lembur per hari (jam), pisahkan koma
                <Input inputMode="decimal" placeholder="mis. 2, 1.5, 3" value={lembur} onChange={(e) => setLembur(e.target.value.replace(/[^\d.,\s]/g, ""))} className="mt-1 w-56" />
                <span className="mt-1 block">Jam ke-1 ×1,5, jam berikutnya ×2 dari upah/jam cabang ({s.input.tetap === false ? "tidak tetap" : "tetap"})</span>
              </label>
            )}
            {jenis === "GAJI" && (
              <label className="block text-12 text-muted-foreground">
                Nilai KPI video dari Tim Media, pisahkan koma
                <Input inputMode="numeric" placeholder="mis. 85, 92, 70" value={kpi} onChange={(e) => setKpi(e.target.value.replace(/[^\d,\s]/g, ""))} className="mt-1 w-56" />
                <span className="mt-1 block">&lt;70 Rp5.000 · 70–79 Rp10.000 · 80–89 Rp20.000 · 90–100 Rp30.000 per video{kpiVideo.length ? ` → ${rupiah(kpiVideo.reduce((n, k) => n + bonusVideo(k), 0))}` : ""}</span>
              </label>
            )}
            <div className="text-12 text-muted-foreground">
              Salah stringing (potong ½ harga senar dari Hub)
              <div className="mt-1 flex gap-2">
                <Input placeholder="Cari senar, mis. BG65" value={cari} onChange={(e) => setCari(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void cariBarang(cari).then(setHasil); }} />
                <Button variant="outline" size="sm" onClick={() => void cariBarang(cari).then(setHasil)}>Cari</Button>
              </div>
              {hasil.map((h) => (
                <button key={h.nama} type="button" className="mt-1 flex w-full justify-between gap-2 rounded-md px-2 py-1 text-left text-14 text-foreground transition-colors hover:bg-muted"
                  onClick={() => { setManual([...manual, { nama: `Salah stringing: ${h.nama}`.slice(0, 120), nominal: -Math.round(h.harga / 2) }]); setHasil([]); setCari(""); }}>
                  <span className="truncate">{h.nama}</span><span className="shrink-0 tabular-nums text-muted-foreground">½ × {rupiah(h.harga)} = {rupiah(Math.round(h.harga / 2))}</span>
                </button>
              ))}
            </div>
            <p className="text-12 text-muted-foreground">Tambahan / potongan lain (bonus penjualan, komisi, denda, dll.)</p>
            {manual.map((m, i) => (
              <div key={i} className="flex gap-2">
                <select value={m.nominal < 0 ? "-" : "+"} onChange={(e) => ubah(i, { nominal: (e.target.value === "-" ? -1 : 1) * Math.abs(m.nominal) })} className={sel}>
                  <option value="+">Tambah</option>
                  <option value="-">Potong</option>
                </select>
                <Input placeholder="Nama, mis. Bonus target" value={m.nama} onChange={(e) => ubah(i, { nama: e.target.value })} />
                <Input inputMode="numeric" placeholder="Nominal" value={m.nominal ? Math.abs(m.nominal).toLocaleString("id-ID") : ""} onChange={(e) => ubah(i, { nominal: (m.nominal < 0 ? -1 : 1) * angka(e.target.value) })} className="w-36" />
                <Button variant="ghost" size="icon" onClick={() => setManual(manual.filter((_, k) => k !== i))}>×</Button>
              </div>
            ))}
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setManual([...manual, { nama: "", nominal: 0 }])}>+ Baris</Button>
              <SubmitButton loading={!!pending} size="sm" disabled={pending} onClick={() => jalan(() => ubahSlip(s.id, { lemburJam: 0, lemburHari, kpiVideo, manual }))}>Simpan slip</SubmitButton>
            </div>
          </>
        ) : (
          <SubmitButton loading={!!pending} variant="outline" size="sm" disabled={pending} onClick={() => jalan(() => kirimSlip(periodeId, s.id))}>Kirim slip ke WA {s.nama.split(" ")[0]}</SubmitButton>
        )}
        <p className="text-12 text-muted-foreground">Rekening: {s.noRek ? `${s.bank} ${s.noRek} a.n. ${s.atasNama}` : "belum diisi"}</p>
      </div>
    </div>
  );
}

// ---------- Data gaji karyawan ----------

type ProfilRow = { userId: string; nama: string; cabang: string; p: ProfilInput };

export function ProfilList({ rows }: { rows: ProfilRow[] }) {
  const [buka, setBuka] = useState<string | null>(null);
  const terisi = rows.filter((r) => r.p.gajiPokok > 0).length;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-24 font-semibold">Data Gaji Karyawan</h1>
        <p className="text-14 text-muted-foreground">{terisi}/{rows.length} karyawan sudah diisi. Hanya yang punya gaji pokok yang ikut dihitung.</p>
      </div>
      <div className="divide-y rounded-lg border bg-card">
        {rows.map((r) => (
          <div key={r.userId}>
            <button onClick={() => setBuka(buka === r.userId ? null : r.userId)} className="flex w-full items-center justify-between gap-3 p-3 text-left hover:bg-muted">
              <span className="min-w-0">
                <b>{r.nama}</b>
                <span className="block text-12 text-muted-foreground">
                  {r.cabang} · {r.p.ptkp} · {[r.p.bpjsKes && "BPJS Kes", r.p.bpjsTk && "BPJS TK"].filter(Boolean).join(", ") || "tanpa BPJS"} · {r.p.noRek ? `${r.p.bank} ${r.p.noRek}` : "rekening belum diisi"}
                </span>
              </span>
              <span className="shrink-0 text-right tabular-nums">
                {r.p.gajiPokok ? <b>{rupiah(upahTetap(r.p))}</b> : <span className="text-12 text-amber-600">Belum diisi</span>}
                {r.p.gajiPokok > 0 && <span className="block text-12 text-muted-foreground">upah tetap / bulan</span>}
              </span>
            </button>
            {buka === r.userId && <ProfilForm r={r} tutup={() => setBuka(null)} />}
          </div>
        ))}
      </div>
    </div>
  );
}

function ProfilForm({ r, tutup }: { r: ProfilRow; tutup: () => void }) {
  const { pending, jalan, router } = useAksi();
  const [p, setP] = useState<ProfilInput>(r.p);
  const set = (x: Partial<ProfilInput>) => setP({ ...p, ...x });
  const ubahT = (i: number, x: Partial<Tunjangan>) => set({ tunjangan: p.tunjangan.map((t, k) => (k === i ? { ...t, ...x } : t)) });
  const lbl = "block text-12 text-muted-foreground";
  return (
    <div className="space-y-4 border-t bg-muted/30 p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={lbl}>Gaji pokok / bulan<Input inputMode="numeric" value={p.gajiPokok ? p.gajiPokok.toLocaleString("id-ID") : ""} onChange={(e) => set({ gajiPokok: angka(e.target.value) })} className="mt-1" /></label>
        <label className={lbl}>Status PTKP (PPh 21)
          <select value={p.ptkp} onChange={(e) => set({ ptkp: e.target.value })} className={`${sel} mt-1 block w-full`}>{PTKP.map((x) => <option key={x}>{x}</option>)}</select>
        </label>
        <label className={lbl}>NPWP / NIK<Input value={p.npwp} onChange={(e) => set({ npwp: e.target.value })} className="mt-1" /></label>
      </div>
      <div className="space-y-2">
        <p className="text-12 text-muted-foreground">Tunjangan (centang &quot;per hari hadir&quot; untuk uang makan/transport harian)</p>
        {p.tunjangan.map((t, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <Input placeholder="Nama, mis. Uang makan" value={t.nama} onChange={(e) => ubahT(i, { nama: e.target.value })} className="w-56" />
            <Input inputMode="numeric" placeholder="Nominal" value={t.nominal ? t.nominal.toLocaleString("id-ID") : ""} onChange={(e) => ubahT(i, { nominal: angka(e.target.value) })} className="w-36" />
            <label className="flex items-center gap-1 text-14"><input type="checkbox" checked={!!t.perHari} onChange={(e) => ubahT(i, { perHari: e.target.checked })} /> per hari hadir</label>
            <Button variant="ghost" size="icon" onClick={() => set({ tunjangan: p.tunjangan.filter((_, k) => k !== i) })}>×</Button>
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={() => set({ tunjangan: [...p.tunjangan, { nama: "", nominal: 0 }] })}>+ Tunjangan</Button>
      </div>
      <div className="flex flex-wrap gap-4 text-14">
        <label className="flex items-center gap-2"><input type="checkbox" checked={p.bpjsKes} onChange={(e) => set({ bpjsKes: e.target.checked })} /> BPJS Kesehatan</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={p.bpjsTk} onChange={(e) => set({ bpjsTk: e.target.checked })} /> BPJS Ketenagakerjaan</label>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={lbl}>Bank<Input placeholder="BCA" value={p.bank} onChange={(e) => set({ bank: e.target.value })} className="mt-1" /></label>
        <label className={lbl}>No. rekening<Input inputMode="numeric" value={p.noRek} onChange={(e) => set({ noRek: e.target.value })} className="mt-1" /></label>
        <label className={lbl}>Atas nama<Input value={p.atasNama} onChange={(e) => set({ atasNama: e.target.value })} className="mt-1" /></label>
      </div>
      <div className="flex gap-2">
        <SubmitButton loading={!!pending} disabled={pending} onClick={() => jalan(() => simpanProfil(r.userId, p), () => { tutup(); router.refresh(); })}>Simpan</SubmitButton>
        <Button variant="ghost" onClick={tutup}>Batal</Button>
      </div>
    </div>
  );
}

// ---------- Kasbon ----------

type KasbonRow = { id: string; nama: string; tanggal: string; jumlah: number; cicilan: number; sisa: number; ket: string; oleh: string };

export function KasbonClient({ users, rows }: { users: { id: string; nama: string }[]; rows: KasbonRow[] }) {
  const { pending, jalan, router } = useAksi();
  const [f, setF] = useState({ userId: "", jumlah: 0, cicilan: 0, ket: "" });
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-24 font-semibold">Kasbon</h1>
        <p className="text-14 text-muted-foreground">Cicilan dipotong otomatis di slip gaji tiap periode difinalkan, sampai sisa 0.</p>
      </div>
      <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-card p-4">
        <select value={f.userId} onChange={(e) => setF({ ...f, userId: e.target.value })} className={sel}>
          <option value="">Pilih karyawan</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.nama}</option>)}
        </select>
        <Input inputMode="numeric" placeholder="Jumlah kasbon" value={f.jumlah ? f.jumlah.toLocaleString("id-ID") : ""} onChange={(e) => setF({ ...f, jumlah: angka(e.target.value) })} className="w-40" />
        <Input inputMode="numeric" placeholder="Cicilan / periode" value={f.cicilan ? f.cicilan.toLocaleString("id-ID") : ""} onChange={(e) => setF({ ...f, cicilan: angka(e.target.value) })} className="w-40" />
        <Input placeholder="Keterangan" value={f.ket} onChange={(e) => setF({ ...f, ket: e.target.value })} className="w-56" />
        <SubmitButton loading={!!pending} disabled={pending || !f.userId} onClick={() => jalan(() => tambahKasbon(f.userId, f.jumlah, f.cicilan, f.ket), () => { setF({ userId: "", jumlah: 0, cicilan: 0, ket: "" }); router.refresh(); })}>Tambah kasbon</SubmitButton>
      </div>
      <div className="divide-y rounded-lg border bg-card">
        {!rows.length && <p className="p-6 text-center text-14 text-muted-foreground">Belum ada kasbon.</p>}
        {rows.map((k) => (
          <div key={k.id} className={`flex items-center justify-between gap-3 p-3 ${k.sisa ? "" : "opacity-50"}`}>
            <span className="min-w-0">
              <b>{k.nama}</b> · {k.tanggal}
              <span className="block text-12 text-muted-foreground">{rupiah(k.jumlah)} · cicilan {rupiah(k.cicilan)}{k.ket && ` · ${k.ket}`}{k.oleh && ` · dicatat ${k.oleh}`}</span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="text-right tabular-nums"><b>{k.sisa ? rupiah(k.sisa) : "Lunas"}</b>{k.sisa > 0 && <span className="block text-12 text-muted-foreground">sisa</span>}</span>
              <Button variant="ghost" size="icon" disabled={pending} onClick={() => confirm(`Hapus kasbon ${k.nama}?`) && jalan(() => hapusKasbon(k.id))}>×</Button>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- Aturan ----------

export function AturanForm({ awal, cabang }: { awal: Aturan; cabang: { id: string; name: string }[] }) {
  const { pending, jalan } = useAksi();
  const [a, setA] = useState(awal);
  const set = (x: Partial<Aturan>) => setA({ ...a, ...x });
  const num = (k: keyof Aturan, label: string, hint?: string) => (
    <label className="block text-12 text-muted-foreground">
      {label}
      <Input inputMode="decimal" value={String(a[k])} onChange={(e) => set({ [k]: Number(e.target.value.replace(/[^\d.]/g, "")) || 0 } as Partial<Aturan>)} className="mt-1" />
      {hint && <span className="mt-1 block">{hint}</span>}
    </label>
  );
  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="text-24 font-semibold">Aturan Gaji</h1>
        <p className="text-14 text-muted-foreground">Berlaku untuk perhitungan berikutnya. Periode yang sudah final tidak berubah.</p>
      </div>
      <div className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2">
        {num("mulaiTanggal", "Tanggal mulai periode", "1 = bulan kalender. 26 = tgl 26 bulan lalu s/d 25.")}
        {num("hariKerja", "Hari kerja / bulan", "Pembagi gaji harian untuk potong alpa/izin.")}
        <label className="block text-12 text-muted-foreground">
          PPh 21
          <select value={a.pph21} onChange={(e) => set({ pph21: e.target.value as Aturan["pph21"] })} className={`${sel} mt-1 block w-full`}>
            <option value="potong">Dipotong dari gaji karyawan</option>
            <option value="tanggung">Ditanggung perusahaan</option>
            <option value="tidak">Tidak dihitung</option>
          </select>
          <span className="mt-1 block">Metode TER. Gaji di bawah ±Rp5,4 jt/bulan = 0%.</span>
        </label>
        {num("jkkPersen", "BPJS JKK (%)", "Risiko sangat rendah (toko) = 0,24.")}
        {num("batasBpjsKes", "Batas upah BPJS Kesehatan (Rp)")}
        {num("batasJp", "Batas upah BPJS JP (Rp)", "Diperbarui BPJS tiap tahun.")}
      </div>
      <div className="space-y-3 rounded-lg border bg-card p-4">
        <h2 className="text-16 font-semibold">Potongan gaji</h2>
        <div className="space-y-1 text-14">
          <p><b className="font-medium">Telat shift</b>: gaji pokok ÷ total menit kerja terjadwal (roster, tanpa hari libur & lembur) × total menit telat, dibulatkan di akhir periode.</p>
          <p className="text-12 text-muted-foreground">Contoh: Rp2.624.387 ÷ 9.600 menit × 25 menit telat = Rp6.834</p>
          <p><b className="font-medium">Telat lembur</b>: upah lembur dibayar sesuai menit aktual. Kepala Cabang isi menit telat saat ACC lembur.</p>
          <p className="text-12 text-muted-foreground">Contoh: jadwal 1 jam, telat 10 menit → dibayar 50/60 jam</p>
        </div>
        <label className="flex items-center gap-2 text-14"><input type="checkbox" checked={a.potongAlpa} onChange={(e) => set({ potongAlpa: e.target.checked })} /> Alpa / izin memotong gaji pegawai tidak tetap (masa kerja &lt; 1 tahun): gaji pokok ÷ hari kerja per hari</label>
        <p className="text-12 text-muted-foreground">Pegawai tetap (masa kerja ≥ 1 tahun): gaji pokok utuh walau cuti / izin.</p>
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <div className="p-4 pb-2">
          <h2 className="text-16 font-semibold">Bonus</h2>
          <p className="text-14"><b className="font-medium">Lembur</b>: upah per jam = dasar upah bulanan cabang ÷ 173. Jam ke-1 ×1,5, jam berikutnya ×2. Bonus penjualan & bonus video diisi di slip.</p>
        </div>
        <table className="w-full text-14">
          <thead><tr className="border-b text-left text-12 text-muted-foreground">{["Cabang", "Dasar upah tetap", "Dasar upah tidak tetap", "Upah lembur/jam (tetap / tidak)"].map((h) => <th key={h} className="px-3 py-2 font-normal">{h}</th>)}</tr></thead>
          <tbody>
            {cabang.map((b) => {
              const c = a.cabang?.[b.id] ?? { upahTetap: 0, upahKontrak: 0 };
              const setC = (x: Partial<typeof c>) => set({ cabang: { ...a.cabang, [b.id]: { ...c, ...x } } });
              const f = (k: "upahTetap" | "upahKontrak") => <Input inputMode="numeric" value={c[k] ? c[k].toLocaleString("id-ID") : ""} onChange={(e) => setC({ [k]: angka(e.target.value) })} className="w-32" />;
              return (
                <tr key={b.id} className="border-b last:border-0">
                  <td className="px-3 py-2">{b.name}</td>
                  <td className="px-3 py-2">{f("upahTetap")}</td>
                  <td className="px-3 py-2">{f("upahKontrak")}</td>
                  <td className="px-3 py-2 tabular-nums text-muted-foreground">{rupiah(Math.round(c.upahTetap / 173))} / {rupiah(Math.round(c.upahKontrak / 173))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <SubmitButton loading={!!pending} disabled={pending} onClick={() => jalan(() => simpanAturan(a))}>Simpan aturan</SubmitButton>
    </div>
  );
}

export function TargetForm({ bulan, staf, awal }: { bulan: string; staf: { id: string; nama: string; cabang: string; capaian: number }[]; awal: Record<string, number> }) {
  const { pending, jalan, router } = useAksi();
  const [t, setT] = useState(awal);
  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-24 font-semibold">Target Sales Individu</h1>
          <p className="text-14 text-muted-foreground">Diisi manual per periode gaji. Capaian = nota offline yang dibuat akun sales itu di POS</p>
        </div>
        <Input type="month" defaultValue={bulan} onChange={(e) => e.target.value && router.push(`/payroll/target?bulan=${e.target.value}`)} className="w-44" />
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-14">
          <thead><tr className="border-b text-left text-12 text-muted-foreground">{["Nama", "Cabang", "Target", "Capaian", "%"].map((h, i) => <th key={h} className={`px-3 py-2 font-normal ${i > 1 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
          <tbody>
            {staf.map((s) => (
              <tr key={s.id} className="border-b last:border-0">
                <td className="px-3 py-2">{s.nama}</td>
                <td className="px-3 py-2 text-muted-foreground">{s.cabang}</td>
                <td className="px-3 py-2"><Input inputMode="numeric" value={t[s.id] ? t[s.id].toLocaleString("id-ID") : ""} onChange={(e) => setT({ ...t, [s.id]: angka(e.target.value) })} className="ml-auto w-40 text-right" /></td>
                <td className="px-3 py-2 text-right tabular-nums">{rupiah(s.capaian)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{t[s.id] ? `${Math.round((s.capaian / t[s.id]) * 100)}%` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <SubmitButton loading={!!pending} disabled={pending} onClick={() => jalan(() => simpanTarget(bulan, t))}>Simpan target</SubmitButton>
    </div>
  );
}

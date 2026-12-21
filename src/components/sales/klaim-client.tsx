"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { ajukanKasbon, ajukanLembur, ajukanReimburse, batalKlaim, kegiatanTanggal, reviewLembur } from "@/server/actions/klaim";
import { SubmitButton } from "@/components/ui/submit-button";

export type KlaimRow = { id: string; nama?: string; jenis: string; tanggal: string; jam: number | null; jumlah: number | null; ket: string; kegiatan: string | null; status: string; catatan: string | null };
const rp = (n: number) => "Rp " + n.toLocaleString("id-ID");
const STATUS: Record<string, { label: string; dot: string }> = {
  PENDING: { label: "Menunggu", dot: "bg-amber-500" },
  DISETUJUI: { label: "Disetujui", dot: "bg-success" },
  DITOLAK: { label: "Ditolak", dot: "bg-destructive" },
};
const hariIni = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const tgl = (t: string) => new Date(`${t}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });
const sel = "h-9 rounded-lg border bg-background px-2 text-14";

function useAksi() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const jalan = (f: () => Promise<{ ok: boolean; message?: string }>, after?: () => void) =>
    start(async () => {
      const r = await f();
      if (!r.ok) return alert(r.message ?? "Gagal");
      after?.();
      router.refresh();
    });
  return { pending, jalan };
}

export function KlaimPanel({ milik, antrean }: { milik: KlaimRow[]; antrean: KlaimRow[] | null }) {
  const { pending, jalan } = useAksi();
  const [jenis, setJenis] = useState<"LEMBUR" | "REIMBURSE" | "KASBON">("LEMBUR");
  const [bulan, setBulan] = useState("1");
  const [telat, setTelat] = useState<Record<string, string>>({});
  const [tanggal, setTanggal] = useState(hariIni());
  const [jam, setJam] = useState("");
  const [kegiatan, setKegiatan] = useState<string[] | null>(null);
  const [pilih, setPilih] = useState("");
  const [jumlah, setJumlah] = useState(0);
  const [ket, setKet] = useState("");
  const [foto, setFoto] = useState<File | null>(null);

  const cekKegiatan = (t: string) => {
    setTanggal(t);
    setKegiatan(null);
    void kegiatanTanggal(t).then((k) => { setKegiatan(k); setPilih(k[0] ?? ""); });
  };
  const reset = () => { setJam(""); setJumlah(0); setKet(""); setFoto(null); setBulan("1"); };
  const kirim = () => {
    if (jenis === "LEMBUR") return jalan(() => ajukanLembur({ tanggal, jam: Number(jam.replace(",", ".")), kegiatan: pilih, ket }), reset);
    if (jenis === "KASBON") return jalan(() => ajukanKasbon({ jumlah, bulan: Number(bulan), ket }), reset);
    if (!foto) return alert("Upload foto nota.");
    jalan(async () => {
      const b64 = await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] ?? ""); r.readAsDataURL(foto); });
      return ajukanReimburse({ tanggal, jumlah, ket, foto: b64, mime: foto.type });
    }, reset);
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
      <section className="space-y-4 rounded-2xl border bg-card p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-16 font-medium">Ajukan</h2>
          <div className="inline-flex rounded-xl bg-muted p-[3px] text-12">
            {(["LEMBUR", "REIMBURSE", "KASBON"] as const).map((j) => (
              <button key={j} type="button" onClick={() => { setJenis(j); if (j === "LEMBUR") cekKegiatan(tanggal); }} className={`rounded-lg px-3 py-1 font-medium transition-colors ${jenis === j ? "bg-background shadow-sm" : "text-muted-foreground"}`}>
                {j === "LEMBUR" ? "Lembur" : j === "KASBON" ? "Kasbon" : "Reimbursement"}
              </button>
            ))}
          </div>
        </div>
        {jenis !== "KASBON" && <label className="block text-12 text-muted-foreground">
          {jenis === "REIMBURSE" ? "Tanggal di nota (maks 30 hari lalu)" : "Tanggal"}
          <Input type="date" value={tanggal} max={hariIni()} min={jenis === "REIMBURSE" ? new Date(Date.parse(hariIni()) - 30 * 86_400_000).toISOString().slice(0, 10) : undefined} onChange={(e) => (jenis === "LEMBUR" ? cekKegiatan(e.target.value) : setTanggal(e.target.value))} onFocus={() => jenis === "LEMBUR" && kegiatan === null && cekKegiatan(tanggal)} className="mt-1 w-44" />
        </label>}
        {jenis === "KASBON" ? (
          <>
            <label className="block text-12 text-muted-foreground">
              Jumlah
              <Input inputMode="numeric" value={jumlah ? jumlah.toLocaleString("id-ID") : ""} onChange={(e) => setJumlah(Number(e.target.value.replace(/\D/g, "")) || 0)} className="mt-1 w-44" />
            </label>
            <label className="block text-12 text-muted-foreground">
              Dicicil
              <select value={bulan} onChange={(e) => setBulan(e.target.value)} className={`${sel} mt-1 block w-44`}>
                {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i ? `${i + 1}× gaji` : "Langsung 1× gaji"}</option>)}
              </select>
              {jumlah > 0 && <span className="mt-1 block tabular-nums">Dipotong {rp(Math.ceil(jumlah / Number(bulan)))} per gaji</span>}
            </label>
          </>
        ) : jenis === "LEMBUR" ? (
          <>
            <label className="block text-12 text-muted-foreground">
              Kegiatan di kalender
              {kegiatan === null ? (
                <span className="mt-1 block">Pilih tanggal untuk melihat kegiatan</span>
              ) : kegiatan.length ? (
                <select value={pilih} onChange={(e) => setPilih(e.target.value)} className={`${sel} mt-1 block w-full`}>
                  {kegiatan.map((k) => <option key={k}>{k}</option>)}
                </select>
              ) : (
                <span className="mt-1 block text-destructive">Tidak ada kegiatan di kalender tanggal ini, lembur tidak bisa diajukan</span>
              )}
            </label>
            <label className="block text-12 text-muted-foreground">
              Jam lembur
              <Input inputMode="decimal" placeholder="mis. 2" value={jam} onChange={(e) => setJam(e.target.value.replace(/[^\d.,]/g, ""))} className="mt-1 w-28" />
            </label>
          </>
        ) : (
          <>
            <label className="block text-12 text-muted-foreground">
              Jumlah
              <Input inputMode="numeric" value={jumlah ? jumlah.toLocaleString("id-ID") : ""} onChange={(e) => setJumlah(Number(e.target.value.replace(/\D/g, "")) || 0)} className="mt-1 w-44" />
            </label>
            <label className="block text-12 text-muted-foreground">
              Foto nota
              <input type="file" accept="image/*" capture="environment" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} className="mt-1 block text-14 text-foreground" />
            </label>
          </>
        )}
        <label className="block text-12 text-muted-foreground">
          {jenis === "LEMBUR" ? "Keterangan" : "Keperluan"}
          <Input value={ket} onChange={(e) => setKet(e.target.value)} className="mt-1" />
        </label>
        <SubmitButton loading={!!pending} disabled={pending || (jenis === "LEMBUR" && !kegiatan?.length)} onClick={kirim}>{jenis === "LEMBUR" ? "Ajukan lembur" : jenis === "KASBON" ? "Ajukan kasbon" : "Ajukan reimbursement"}</SubmitButton>
        <p className="text-12 text-muted-foreground">{jenis === "LEMBUR" ? "Disetujui Kepala Cabang, lalu otomatis masuk slip gaji" : jenis === "KASBON" ? "Disetujui Finance, lalu otomatis dipotong dari gaji" : "Disetujui Finance, lalu dibayar ke rekeningmu"}</p>
      </section>

      <div className="space-y-5">
        {antrean && (
          <section className="rounded-2xl border bg-card">
            <h2 className="p-5 pb-3 text-16 font-medium">Lembur perlu ACC <span className="text-14 font-normal tabular-nums text-muted-foreground">{antrean.length}</span></h2>
            <ul className="border-t text-14">
              {antrean.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3 last:border-0">
                  <div className="min-w-0">
                    <p>{k.nama} · {tgl(k.tanggal)} · <span className="tabular-nums">{k.jam} jam</span></p>
                    <p className="text-12 text-muted-foreground">{k.kegiatan}{k.ket !== "-" ? ` · ${k.ket}` : ""}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 text-12 text-muted-foreground">
                      Telat
                      <Input inputMode="numeric" value={telat[k.id] ?? ""} placeholder="0" onChange={(e) => setTelat({ ...telat, [k.id]: e.target.value.replace(/\D/g, "") })} className="h-8 w-14" aria-label="Menit telat mulai lembur" />
                      mnt
                    </label>
                    <SubmitButton loading={!!pending} size="sm" disabled={pending} onClick={() => jalan(() => reviewLembur(k.id, true, "", Number(telat[k.id]) || 0))}>Setujui</SubmitButton>
                    <SubmitButton loading={!!pending} size="sm" variant="ghost" disabled={pending} onClick={() => { const c = prompt("Alasan ditolak?"); if (c !== null) jalan(() => reviewLembur(k.id, false, c)); }}>Tolak</SubmitButton>
                  </div>
                </li>
              ))}
              {!antrean.length && <li className="px-5 py-3 text-muted-foreground">Tidak ada antrean</li>}
            </ul>
          </section>
        )}
        <section className="rounded-2xl border bg-card">
          <h2 className="p-5 pb-3 text-16 font-medium">Pengajuan saya</h2>
          <ul className="border-t text-14">
            {milik.map((k) => (
              <li key={k.id} className="flex items-center justify-between gap-3 border-b px-5 py-3 last:border-0">
                <div className="min-w-0">
                  <p>{k.jenis === "LEMBUR" ? `Lembur ${Math.round((k.jam ?? 0) * 100) / 100} jam` : k.jenis === "KASBON" ? `Kasbon ${rp(k.jumlah ?? 0)} · ${k.jam}× gaji` : `Reimbursement ${rp(k.jumlah ?? 0)}`} <span className="text-muted-foreground">· {tgl(k.tanggal)}</span></p>
                  <p className="truncate text-12 text-muted-foreground">{k.kegiatan ?? k.ket}{k.catatan ? ` · ${k.catatan}` : ""}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-12">
                  <span className="inline-flex items-center gap-1.5"><span className={`h-1.5 w-1.5 rounded-full ${STATUS[k.status]?.dot}`} />{STATUS[k.status]?.label ?? k.status}</span>
                  {k.status === "PENDING" && <button type="button" className="text-muted-foreground underline" disabled={pending} onClick={() => jalan(() => batalKlaim(k.id))}>Batal</button>}
                </div>
              </li>
            ))}
            {!milik.length && <li className="px-5 py-3 text-muted-foreground">Belum ada pengajuan</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}

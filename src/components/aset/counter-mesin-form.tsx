"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { bacaCounter, simpanCounter } from "@/server/actions/aset";
import { SubmitButton } from "@/components/ui/submit-button";

export type Mesin = { id: string; kode: string; nama: string; petunjuk: string };

/** Satu langkah buka kasir: foto counter mesin → n8n baca → staf cek angkanya → simpan → onDone. */
export function SatuMesin({ m, onDone }: { m: Mesin; onDone: () => void }) {
  const [baca, setBaca] = useState<{ key: string; nilaiAi: number | null } | null>(null);
  const [nilai, setNilai] = useState("");
  const [pesan, setPesan] = useState("");
  const [peringatan, setPeringatan] = useState("");
  const [busy, setBusy] = useState(false);

  async function foto(f: File | undefined) {
    if (!f) return;
    setBusy(true); setPesan(""); setPeringatan(""); setBaca(null);
    const fd = new FormData();
    fd.set("asetId", m.id);
    fd.set("foto", f);
    const r = await bacaCounter(fd);
    setBusy(false);
    if (!r.ok) return setPesan(r.message);
    setBaca(r);
    setNilai(r.nilaiAi != null ? String(r.nilaiAi) : "");
    if (r.nilaiAi == null) setPesan("Angka tidak terbaca, ketik manual sesuai layar.");
  }

  async function simpan() {
    if (!baca || nilai === "") return;
    setBusy(true);
    const r = await simpanCounter({ asetId: m.id, key: baca.key, nilai: Number(nilai), nilaiAi: baca.nilaiAi, paksa: !!peringatan });
    setBusy(false);
    if (!r.ok) return setPesan(r.message);
    if (r.peringatan) return setPeringatan(r.peringatan);
    onDone();
  }

  return (
    <div className="space-y-2 rounded-xl border bg-card p-3">
      <div>
        <p className="text-14 font-medium">{m.kode} · {m.nama}</p>
        {m.petunjuk && <p className="text-12 text-muted-foreground">{m.petunjuk}</p>}
      </div>
      <input type="file" accept="image/*" capture="environment" disabled={busy} onChange={(e) => foto(e.target.files?.[0])} className="block text-13" />
      {busy && <p className="text-12 text-muted-foreground">Memproses…</p>}
      {baca && (
        <div className="flex items-end gap-2">
          <label className="space-y-1">
            <span className="block text-12 text-muted-foreground">Angka counter</span>
            <input value={nilai} onChange={(e) => { setNilai(e.target.value.replace(/\D/g, "").slice(0, 10)); setPeringatan(""); }} inputMode="numeric" className="h-9 w-40 rounded-md border bg-background px-3 text-14 tabular-nums" />
          </label>
          <SubmitButton loading={!!busy} disabled={busy || nilai === ""} onClick={simpan}>{peringatan ? "Angka sudah benar, simpan" : "Simpan"}</SubmitButton>
        </div>
      )}
      {peringatan && <p className="text-12 text-amber-700">{peringatan}</p>}
      {pesan && <p className="text-12 text-destructive">{pesan}</p>}
    </div>
  );
}

/** Kasir sudah dibuka tapi counter mesin hari ini belum lengkap (mis. mesin baru didaftarkan) → foto susulan; POS terkunci sampai lengkap. */
export function CounterSusulan({ mesin }: { mesin: Mesin[] }) {
  const router = useRouter();
  return (
    <section className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-5 dark:border-amber-900 dark:bg-amber-950/30">
      <div>
        <h2 className="text-16 font-semibold">Foto Counter Mesin Senar</h2>
        <p className="text-12 text-muted-foreground">Wajib sebelum jualan di POS hari ini.</p>
      </div>
      {mesin.map((m) => <SatuMesin key={m.id} m={m} onDone={() => router.refresh()} />)}
    </section>
  );
}

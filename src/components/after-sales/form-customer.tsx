"use client";

import { useState } from "react";
import { asKirim } from "@/server/actions/after-sales";

const POTONG = 8 * 1024 * 1024; // < 100 MB Cloudflare, ≥ 5 MB minimal bagian S3

/** Unggah 1 file bertahap ke /api/as/up → kunci storage. */
async function unggah(tok: string, f: File, onPct: (n: number) => void): Promise<string> {
  const q = (s: string) => `/api/as/up?tok=${encodeURIComponent(tok)}&${s}`;
  const js = async (r: Response) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Gagal mengunggah"); return j; };
  const { key, uploadId } = await js(await fetch(q("step=start"), { method: "POST", body: JSON.stringify({ name: f.name, type: f.type, size: f.size }) }));
  const parts: { n: number; etag: string }[] = [];
  const total = Math.max(1, Math.ceil(f.size / POTONG));
  for (let i = 0; i < total; i++) {
    const { etag } = await js(await fetch(q(`step=part&key=${encodeURIComponent(key)}&uploadId=${encodeURIComponent(uploadId)}&n=${i + 1}`), { method: "POST", body: f.slice(i * POTONG, (i + 1) * POTONG) }));
    parts.push({ n: i + 1, etag });
    onPct(Math.round(((i + 1) / total) * 100));
  }
  await js(await fetch(q(`step=finish&key=${encodeURIComponent(key)}&uploadId=${encodeURIComponent(uploadId)}`), { method: "POST", body: JSON.stringify({ parts }) }));
  return key;
}

export function FormCustomer({ tok, jenis }: { tok: string; jenis: string }) {
  const [alasan, setAlasan] = useState("");
  const [rekening, setRekening] = useState("");
  const [foto, setFoto] = useState<File[]>([]);
  const [nota, setNota] = useState<File | null>(null);
  const [video, setVideo] = useState<File | null>(null);
  const [prog, setProg] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const perluVideo = jenis !== "CASHBACK";
  const perluRek = jenis !== "RETUR";

  const kirim = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!foto.length || !nota || (perluVideo && !video)) return setMsg({ ok: false, text: "Lengkapi foto barang, foto nota" + (perluVideo ? ", dan video unboxing." : ".") });
    setBusy(true);
    try {
      const semua = [...foto.map((f, i) => [`Foto barang ${i + 1}`, f] as const), ["Foto nota", nota] as const, ...(video ? [["Video unboxing", video] as const] : [])];
      const keys: string[] = [];
      for (const [label, f] of semua) keys.push(await unggah(tok, f, (n) => setProg(`Mengunggah ${label}… ${n}%`)));
      setProg("Mengirim…");
      const r = await asKirim(tok, { alasan, rekening, fotoKeys: keys.slice(0, foto.length), notaKey: keys[foto.length], videoKey: video ? keys[foto.length + 1] : "" });
      setMsg({ ok: r.ok, text: r.message });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message || "Gagal, coba lagi." });
    }
    setProg("");
    setBusy(false);
  };

  if (msg?.ok) return <p className="rounded-lg border bg-card p-4 text-14">{msg.text}</p>;
  const lbl = "block space-y-1.5 text-14 font-medium";
  const inp = "w-full rounded-md border bg-background px-3 py-2 text-14 font-normal";
  return (
    <form onSubmit={kirim} className="space-y-4">
      <label className={lbl}>
        Alasan
        <textarea required value={alasan} onChange={(e) => setAlasan(e.target.value)} rows={4} maxLength={1000} className={inp} placeholder="Ceritakan kendalanya" />
      </label>
      <label className={lbl}>
        Foto barang (boleh lebih dari 1)
        <input type="file" accept="image/*" multiple onChange={(e) => setFoto([...(e.target.files ?? [])].slice(0, 8))} className={inp} />
      </label>
      <label className={lbl}>
        Foto nota / invoice
        <input type="file" accept="image/*,application/pdf" onChange={(e) => setNota(e.target.files?.[0] ?? null)} className={inp} />
      </label>
      <label className={lbl}>
        Video unboxing{perluVideo ? "" : " (jika ada)"}
        <input type="file" accept="video/*" onChange={(e) => setVideo(e.target.files?.[0] ?? null)} className={inp} />
      </label>
      {perluRek && (
        <label className={lbl}>
          Rekening / e-wallet pengembalian dana
          <input required value={rekening} onChange={(e) => setRekening(e.target.value)} maxLength={200} className={inp} placeholder="Bank / e-wallet · nomor · atas nama" />
        </label>
      )}
      {prog && <p className="text-13 text-muted-foreground">{prog}</p>}
      {msg && <p className="text-13 text-destructive">{msg.text}</p>}
      <button disabled={busy} className="h-11 w-full rounded-md bg-primary text-14 font-medium text-primary-foreground disabled:opacity-50">{busy ? "Mengirim…" : "Kirim pengajuan"}</button>
    </form>
  );
}

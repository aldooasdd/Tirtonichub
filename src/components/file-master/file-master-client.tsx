"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { compressImage } from "@/lib/image";
import { hapusFotoRil, uploadFotoRil } from "@/server/actions/file-master";
import { SubmitButton } from "@/components/ui/submit-button";

type Produk = { key: string; nama: string; image: string | null; fotos: { id: string; key: string }[] };
const src = (key: string) => `/api/file?key=${encodeURIComponent(key)}`;

export function FileMasterClient({ produk, judul = "File Master", ket = "Foto ril produk (jepretan HP). Semua orang boleh bantu upload." }: { produk: Produk[]; judul?: string; ket?: string }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"semua" | "belum" | "sudah">("semua");
  const [pilih, setPilih] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const list = useMemo(() => {
    const kata = q.toLowerCase().split(/\s+/).filter(Boolean);
    return produk
      .filter((p) => kata.every((k) => p.nama.toLowerCase().includes(k)))
      .filter((p) => (filter === "belum" ? !p.fotos.length : filter === "sudah" ? p.fotos.length > 0 : true))
      .slice(0, 100);
  }, [produk, q, filter]);
  const p = produk.find((x) => x.key === pilih);
  const sudah = produk.filter((x) => x.fotos.length).length;

  function upload(files: FileList | null) {
    if (!p || !files?.length) return;
    start(async () => {
      setMsg("Mengupload…");
      const fd = new FormData();
      fd.set("produkKey", p.key);
      fd.set("produkNama", p.nama);
      for (const f of Array.from(files)) fd.append("foto", new File([await compressImage(f, 1600, 0.8)], "foto.jpg", { type: "image/jpeg" }));
      const r = await uploadFotoRil(fd);
      setMsg(r.message);
      if (fileRef.current) fileRef.current.value = "";
    });
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <h1 className="text-24 font-semibold">{judul}</h1>
        <p className="text-14 text-muted-foreground">
          {ket} {sudah}/{produk.length} produk sudah ada foto.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari produk…" className="max-w-sm" />
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="rounded-lg border bg-background px-2 text-14">
          <option value="semua">Semua</option>
          <option value="belum">Belum ada foto</option>
          <option value="sudah">Sudah ada foto</option>
        </select>
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <ul className="max-h-[70vh] divide-y overflow-y-auto rounded-lg border bg-card">
          {list.map((x) => (
            <li key={x.key}>
              <button
                onClick={() => { setPilih(x.key); setMsg(""); }}
                className={`flex w-full items-center gap-3 p-2 text-left hover:bg-muted ${pilih === x.key ? "bg-muted" : ""}`}
              >
                {x.image ? <img src={x.image} alt="" className="h-10 w-10 shrink-0 rounded object-cover" /> : <div className="h-10 w-10 shrink-0 rounded bg-muted" />}
                <span className="min-w-0 flex-1 truncate text-14">{x.nama}</span>
                <span className={`shrink-0 text-12 ${x.fotos.length ? "text-emerald-500" : "text-muted-foreground"}`}>{x.fotos.length} foto</span>
              </button>
            </li>
          ))}
          {!list.length && <li className="p-4 text-14 text-muted-foreground">Tidak ada produk.</li>}
        </ul>

        <div className="space-y-3 rounded-lg border bg-card p-4">
          {!p ? (
            <p className="text-14 text-muted-foreground">Pilih produk di kiri untuk upload foto ril.</p>
          ) : (
            <>
              <h2 className="text-16 font-semibold">{p.nama}</h2>
              <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
              <div className="flex items-center gap-3">
                <Button disabled={busy} onClick={() => fileRef.current?.click()}>{busy ? "Mengupload…" : "Upload / foto"}</Button>
                {msg && <span className="text-12 text-muted-foreground">{msg}</span>}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {p.fotos.map((f) => (
                  <div key={f.id} className="relative">
                    <a href={src(f.key)} target="_blank" rel="noreferrer">
                      <img src={src(f.key)} alt="" className="aspect-square w-full rounded object-cover" />
                    </a>
                    <SubmitButton polos loading={!!busy}
                      disabled={busy}
                      onClick={() => confirm("Hapus foto ini?") && start(async () => setMsg((await hapusFotoRil(f.id)).message))}
                      className="absolute right-1 top-1 rounded bg-black/60 px-2 py-0.5 text-12 text-white"
                    >
                      Hapus
                    </SubmitButton>
                  </div>
                ))}
              </div>
              {!p.fotos.length && <p className="text-12 text-muted-foreground">Belum ada foto ril.</p>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

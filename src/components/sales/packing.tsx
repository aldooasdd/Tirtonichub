"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { compressImage } from "@/lib/image";
import { uploadPackingPhoto, kirimPacking, cekPacking } from "@/server/actions/packing";
import type { Cek } from "@/lib/packing";

export type PackingRow = { id: string; at: string; by: string; note: string | null; photoKeys: string[]; cek: Cek };

const url = (k: string) => `/api/file?key=${encodeURIComponent(k)}`;

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] ?? "");
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
}

/** Sales: pilih/foto banyak foto packing + catatan → kirim ke Order Specialist. */
export function PackingKirim({ rows }: { rows: PackingRow[] }) {
  const router = useRouter();
  const [keys, setKeys] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function tambah(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    const arr = Array.from(files);
    const baru: string[] = [];
    for (const [i, f] of arr.entries()) {
      setMsg(`Mengunggah ${i + 1}/${arr.length}…`);
      const u = await uploadPackingPhoto(await blobToBase64(await compressImage(f))).catch(() => null);
      if (u?.ok && u.key) baru.push(u.key);
    }
    setKeys((k) => [...k, ...baru]);
    setMsg(baru.length < arr.length ? `${arr.length - baru.length} foto gagal diunggah.` : "");
    setBusy(false);
  }

  async function kirim() {
    setBusy(true);
    const r = await kirimPacking(keys, note);
    setBusy(false);
    if (!r.ok) return setMsg(r.message ?? "Gagal kirim.");
    setKeys([]);
    setNote("");
    setMsg("Terkirim ke Order Specialist.");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-24 font-semibold">Foto Packing</h1>
        <p className="text-14 text-muted-foreground">Kirim rekap foto packing ke Order Specialist untuk dicrosscheck.</p>
      </div>

      <div className="space-y-3 rounded-lg border bg-card p-4">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-14 hover:bg-muted">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Tambah foto
          <input type="file" accept="image/*" multiple className="hidden" disabled={busy} onChange={(e) => { void tambah(e.target.files); e.target.value = ""; }} />
        </label>
        {keys.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {keys.map((k) => (
              <button key={k} type="button" title="Hapus" onClick={() => setKeys((a) => a.filter((x) => x !== k))}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url(k)} alt="Foto packing" className="h-20 w-20 rounded-md border object-cover" />
              </button>
            ))}
          </div>
        )}
        <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Catatan (opsional), mis. no. pesanan / kurir" className="w-full rounded-md border bg-background p-2 text-14" rows={2} />
        <div className="flex items-center gap-3">
          <button type="button" disabled={busy || !keys.length} onClick={kirim} className="rounded-md bg-primary px-4 py-2 text-14 font-medium text-primary-foreground disabled:opacity-50">
            Kirim {keys.length ? `${keys.length} foto` : ""}
          </button>
          {msg && <span className="text-14 text-muted-foreground">{msg}</span>}
        </div>
        {keys.length > 0 && <p className="text-12 text-muted-foreground">Ketuk foto untuk menghapus dari daftar.</p>}
      </div>

      <Daftar rows={rows} />
    </div>
  );
}

/** Order Specialist: rekap foto packing + centang per foto (tersimpan, siapa & kapan). */
export function PackingCek({ rows }: { rows: PackingRow[] }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-24 font-semibold">Crosscheck Foto Packing</h1>
        <p className="text-14 text-muted-foreground">Centang tiap foto yang sudah dicocokkan dengan pesanan. Tersimpan otomatis.</p>
      </div>
      <Daftar rows={rows} bisaCek />
    </div>
  );
}

function Daftar({ rows, bisaCek = false }: { rows: PackingRow[]; bisaCek?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [cek, setCek] = useState<Record<string, Cek>>({});

  function ubah(id: string, key: string, checked: boolean, asal: Cek) {
    const now = { ...(cek[id] ?? asal) };
    if (checked) now[key] = { by: "Anda", at: new Date().toISOString() };
    else delete now[key];
    setCek((c) => ({ ...c, [id]: now }));
    start(async () => {
      await cekPacking(id, key, checked);
      router.refresh();
    });
  }

  if (!rows.length) return <p className="rounded-lg border bg-card py-10 text-center text-muted-foreground">Belum ada rekap foto packing.</p>;

  return (
    <div className="space-y-3">
      {rows.map((r) => {
        const c = cek[r.id] ?? r.cek;
        const n = r.photoKeys.filter((k) => c[k]).length;
        const beres = n === r.photoKeys.length;
        return (
          <div key={r.id} className="space-y-3 rounded-lg border bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{r.by}</p>
                <p className="text-12 text-muted-foreground">{r.at} · {r.photoKeys.length} foto</p>
                {r.note && <p className="text-14">{r.note}</p>}
              </div>
              <span className={`text-14 ${beres ? "text-emerald-600" : "text-muted-foreground"}`}>
                {beres ? "Sudah dicek semua" : `Dicek ${n}/${r.photoKeys.length}`}
                {pending && <Loader2 className="ml-1 inline h-3 w-3 animate-spin" />}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {r.photoKeys.map((k) => (
                <div key={k} className="space-y-1">
                  <a href={url(k)} target="_blank" rel="noopener">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url(k)} alt="Foto packing" className={`aspect-square w-full rounded-md border object-cover ${c[k] ? "opacity-60" : ""}`} />
                  </a>
                  {bisaCek ? (
                    <label className="flex cursor-pointer items-start gap-2 text-12">
                      <input type="checkbox" className="mt-0.5" checked={!!c[k]} onChange={(e) => ubah(r.id, k, e.target.checked, r.cek)} />
                      <span>{c[k] ? `${c[k].by} · ${new Date(c[k].at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : "Belum dicek"}</span>
                    </label>
                  ) : (
                    <p className="text-12 text-muted-foreground">{c[k] ? `Dicek ${c[k].by}` : "Belum dicek"}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

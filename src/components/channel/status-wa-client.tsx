"use client";

import { useState, useTransition } from "react";
import { tandaiUpload, susunUlang, simpanMateri, nonaktifMateri } from "@/server/actions/status-wa";
import { SubmitButton } from "@/components/ui/submit-button";

type Item = { id: string; jenis: string; label: string; judul: string; harga: string | null; hargaCoret: string | null; adaFoto: boolean; caption: string };
type Paket = { id: string; postedAt: string | null; oleh: string | null; items: Item[] };

const W = 1080, H = 1920;
const muat = (src: string) =>
  new Promise<HTMLImageElement>((ok, gagal) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = gagal;
    i.src = src;
  });

/** Pecah teks jadi baris sesuai lebar (maks n baris, sisanya "…"). */
function baris(c: CanvasRenderingContext2D, t: string, lebar: number, n: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of t.split(/\s+/)) {
    const next = cur ? `${cur} ${w}` : w;
    if (c.measureText(next).width <= lebar || !cur) cur = next;
    else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  if (out.length > n) {
    out.length = n;
    out[n - 1] = out[n - 1].replace(/\s*\S*$/, "") + "…";
  }
  return out;
}

/** Gambar Status 9:16: foto di atas, label, nama, harga; tanpa foto (tips/testimoni) → kartu teks gelap. */
async function gambar(it: Item): Promise<Blob> {
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const c = cv.getContext("2d")!;
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  const [foto, logo] = await Promise.all([it.adaFoto ? muat(`/api/status-wa/foto/${it.id}`).catch(() => null) : null, muat("/logo-ball.png").catch(() => null)]);
  const gelap = !foto;
  c.fillStyle = gelap ? "#141414" : "#ffffff";
  c.fillRect(0, 0, W, H);
  if (foto) {
    c.fillStyle = "#f3f3f3";
    c.fillRect(0, 0, W, 1320);
    const s = Math.min((W - 80) / foto.width, 1240 / foto.height);
    const fw = foto.width * s, fh = foto.height * s;
    c.drawImage(foto, (W - fw) / 2, 40 + (1240 - fh) / 2, fw, fh);
  }
  // label
  c.font = `600 40px ${font}`;
  const lw = c.measureText(it.label).width + 64;
  c.fillStyle = gelap ? "#ffffff" : "#141414";
  c.beginPath();
  c.roundRect(60, 60, lw, 80, 40);
  c.fill();
  c.fillStyle = gelap ? "#141414" : "#ffffff";
  c.textBaseline = "middle";
  c.fillText(it.label, 92, 101);
  if (logo) c.drawImage(logo, W - 60 - 120, 40, 120, 120 * (logo.height / logo.width));
  c.textBaseline = "alphabetic";
  c.fillStyle = gelap ? "#ffffff" : "#141414";
  if (gelap) {
    c.font = `600 76px ${font}`;
    const bs = baris(c, it.judul, W - 160, 9);
    let y = (H - bs.length * 100) / 2 + 60;
    for (const b of bs) c.fillText(b, 80, (y += 100));
  } else {
    c.font = `600 64px ${font}`;
    let y = 1400;
    for (const b of baris(c, it.judul, W - 160, 3)) c.fillText(b, 80, (y += 80));
    if (it.hargaCoret) {
      y += 90;
      c.font = `400 48px ${font}`;
      c.fillStyle = "#8a8a8a";
      c.fillText(it.hargaCoret, 80, y);
      c.fillRect(80, y - 16, c.measureText(it.hargaCoret).width, 4);
      c.fillStyle = "#141414";
    }
    if (it.harga) {
      c.font = `700 88px ${font}`;
      c.fillText(it.harga, 80, (y += it.hargaCoret ? 100 : 120));
    }
  }
  c.font = `400 40px ${font}`;
  c.fillStyle = gelap ? "#bdbdbd" : "#6b6b6b";
  c.fillText("tirtonic.com · 100% original", 80, H - 80);
  return new Promise((ok, gagal) => cv.toBlob((b) => (b ? ok(b) : gagal(new Error("gagal"))), "image/png"));
}

export function StatusWaClient({ paket, userId, kelola }: { paket: Paket | null; userId: string; kelola: boolean }) {
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const jalan = (fn: () => Promise<{ message: string }>) => start(async () => setMsg((await fn()).message));

  const unduh = async (it: Item, i: number) => {
    const b = await gambar(it).catch(() => null);
    if (!b) return setMsg("Gambar gagal dibuat.");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = `status-${i + 1}-${it.jenis.toLowerCase()}.png`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const salin = async (t: string) => {
    await navigator.clipboard.writeText(t).then(() => setMsg("Caption disalin."), () => setMsg("Gagal menyalin."));
  };

  if (!paket)
    return (
      <div className="rounded-lg border p-4 text-14">
        <p className="text-muted-foreground">Paket hari ini belum disusun (otomatis 07.30 WIB).</p>
        {kelola && (
          <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => jalan(() => susunUlang(userId))} className="mt-3 h-9 rounded-md bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50">
            Susun sekarang
          </SubmitButton>
        )}
        {msg && <p className="mt-2 text-13">{msg}</p>}
      </div>
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-14">
        {paket.postedAt ? (
          <span>
            Sudah diupload{paket.oleh ? ` oleh ${paket.oleh}` : ""} pukul {new Date(paket.postedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })}
          </span>
        ) : (
          <span className="text-muted-foreground">Belum diupload</span>
        )}
        {kelola && !paket.postedAt && (
          <>
            <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => jalan(() => tandaiUpload(paket.id))} className="h-9 rounded-md bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50">
              Sudah upload
            </SubmitButton>
            <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => jalan(() => susunUlang(userId))} className="h-9 rounded-md border px-3 disabled:opacity-50">
              Susun ulang
            </SubmitButton>
          </>
        )}
        {msg && <span className="text-13 text-muted-foreground">{msg}</span>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {paket.items.map((it, i) => (
          <div key={it.id} className="flex flex-col overflow-hidden rounded-lg border">
            <div className={`relative aspect-[9/16] ${it.adaFoto ? "bg-muted" : "bg-neutral-900 text-white"}`}>
              {it.adaFoto && <img src={`/api/status-wa/foto/${it.id}`} alt="" className="absolute inset-x-0 top-0 h-[69%] w-full object-contain p-2" loading="lazy" />}
              <span className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-11 font-semibold ${it.adaFoto ? "bg-neutral-900 text-white" : "bg-white text-neutral-900"}`}>{it.label}</span>
              <div className={`absolute inset-x-0 ${it.adaFoto ? "bottom-0 h-[31%] bg-background p-2" : "inset-y-0 flex items-center p-3"}`}>
                <div>
                  <p className={`font-semibold ${it.adaFoto ? "line-clamp-2 text-13" : "line-clamp-6 text-14"}`}>{it.judul}</p>
                  {it.hargaCoret && <p className="text-12 text-muted-foreground line-through">{it.hargaCoret}</p>}
                  {it.harga && <p className="text-14 font-bold">{it.harga}</p>}
                </div>
              </div>
            </div>
            <p className="line-clamp-3 flex-1 p-2 text-12 text-muted-foreground">{it.caption}</p>
            <div className="flex gap-2 p-2 pt-0">
              <button onClick={() => unduh(it, i)} className="h-8 flex-1 rounded-md border text-13">Unduh</button>
              <button onClick={() => salin(it.caption)} className="h-8 flex-1 rounded-md border text-13">Salin caption</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const NAMA: Record<string, string> = { PROMO: "Promo", PAKET: "Paket hemat", CUCI: "Cuci gudang", TESTIMONI: "Testimoni", TIPS: "Tips & jasa" };
const rp = (n: number) => "Rp" + new Intl.NumberFormat("id-ID").format(n);

export function BahanList({ bahan, kelola, owner }: { bahan: { id: string; jenis: string; judul: string; isi: string | null; harga: number | null; akhir: string | null }[]; kelola: boolean; owner: boolean }) {
  const [pending, start] = useTransition();
  if (!bahan.length) return <p className="text-14 text-muted-foreground">Belum ada bahan aktif. Tips bawaan tetap dipakai bergilir.</p>;
  return (
    <ul className="divide-y rounded-md border text-14">
      {bahan.map((b) => (
        <li key={b.id} className="flex items-center gap-3 p-2">
          <span className="w-24 shrink-0 text-12 text-muted-foreground">{NAMA[b.jenis] ?? b.jenis}</span>
          <span className="flex-1">
            {b.judul}
            {b.harga ? ` · ${rp(b.harga)}` : ""}
            {b.akhir ? <span className="text-12 text-muted-foreground"> · s.d. {b.akhir}</span> : null}
          </span>
          {kelola && (owner || ["TESTIMONI", "TIPS"].includes(b.jenis)) && (
            <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => start(async () => void (await nonaktifMateri(b.id)))} className="h-8 rounded-md border px-2 text-13 disabled:opacity-50">
              Nonaktifkan
            </SubmitButton>
          )}
        </li>
      ))}
    </ul>
  );
}

export function BahanForm({ owner, produk }: { owner: boolean; produk: { key: string; nama: string }[] }) {
  const jenisList = owner ? ["PROMO", "PAKET", "CUCI", "TESTIMONI"] : ["TESTIMONI"];
  const [jenis, setJenis] = useState(jenisList[0]);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const input = "h-9 w-full rounded-md border bg-background px-2 text-14";
  const harga = ["PROMO", "PAKET", "CUCI"].includes(jenis);
  return (
    <form
      action={(fd) => start(async () => setMsg((await simpanMateri(fd)).message))}
      className="grid gap-2 rounded-md border p-3 text-13 sm:grid-cols-2"
    >
      <label>
        Jenis
        <select name="jenis" value={jenis} onChange={(e) => setJenis(e.target.value)} className={input}>
          {jenisList.map((j) => (
            <option key={j} value={j}>{NAMA[j]}</option>
          ))}
        </select>
      </label>
      <label>
        {jenis === "PAKET" ? "Isi paket" : jenis === "TESTIMONI" ? "Judul (mis. nama produk)" : jenis === "TIPS" ? "Judul tips" : "Judul"}
        <input name="judul" required maxLength={200} className={input} />
      </label>
      {jenis !== "TIPS" && (
        <label className="sm:col-span-2">
          Produk (opsional, dari Produk Master yang tayang di tirtonic.com)
          <input name="produkKey" list="status-wa-produk" className={input} placeholder="ketik nama produk" />
          <datalist id="status-wa-produk">
            {produk.map((p) => (
              <option key={p.key} value={p.key}>{p.nama}</option>
            ))}
          </datalist>
        </label>
      )}
      {(jenis === "TESTIMONI" || jenis === "TIPS") && (
        <label className="sm:col-span-2">
          {jenis === "TESTIMONI" ? "Kutipan ulasan (pastikan pelanggan mengizinkan)" : "Teks tips"}
          <textarea name="isi" required maxLength={1000} rows={2} className="w-full rounded-md border bg-background p-2 text-14" />
        </label>
      )}
      {jenis === "TESTIMONI" && (
        <>
          <label>Nama depan<input name="nama" maxLength={60} className={input} /></label>
          <label>Kota<input name="kota" maxLength={60} className={input} /></label>
        </>
      )}
      {harga && (
        <>
          <label>Harga promo / paket<input name="harga" inputMode="numeric" required className={input} /></label>
          <label>Harga normal<input name="hargaNormal" inputMode="numeric" className={input} /></label>
          <label>Mulai<input type="date" name="mulai" className={input} /></label>
          <label>Berakhir<input type="date" name="akhir" className={input} /></label>
        </>
      )}
      <label className="sm:col-span-2">
        Foto (opsional; tanpa foto pakai foto produk)
        <input type="file" name="foto" accept="image/*" className="block text-13" />
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <SubmitButton polos loading={!!pending} disabled={pending} className="h-9 rounded-md bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50">Simpan bahan</SubmitButton>
        {msg && <span className="text-muted-foreground">{msg}</span>}
      </div>
    </form>
  );
}

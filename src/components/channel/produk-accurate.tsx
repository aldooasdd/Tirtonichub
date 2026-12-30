"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { hapusProdukAccurate, isiBarcodeAccurate, isiModalProduk, tambahProdukAccurate, ubahStokAccurate } from "@/server/actions/produk-accurate";
import { KATEGORI_ACC, SATUAN_ACC } from "@/lib/produk-accurate";
import { compressImage } from "@/lib/image";

// Pilih semua + tombol Hapus/Pulihkan untuk tabel Produk Accurate (checkbox name="id" form={form}).
export function PilihHapus({ form, balik }: { form: string; balik: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const boxes = () => [...document.querySelectorAll<HTMLInputElement>(`input[name="id"][form="${form}"]`)];
  const jalan = () => {
    const ids = boxes().filter((b) => b.checked).map((b) => Number(b.value));
    if (!ids.length) return setMsg("Centang barang dulu.");
    if (!confirm(balik ? `Pulihkan ${ids.length} barang?` : `Hapus ${ids.length} barang dari Produk Accurate? Data di Accurate tidak berubah, bisa dipulihkan dari filter Dihapus.`)) return;
    setMsg(`${balik ? "Memulihkan" : "Menghapus"} ${ids.length} barang…`);
    start(async () => {
      try {
        const n = await hapusProdukAccurate(ids, balik);
        setMsg(`${n} barang ${balik ? "dipulihkan" : "dihapus"}.`);
        router.refresh();
      } catch {
        // Halaman dari versi lama (habis deploy) → server tidak kenal aksinya; muat ulang lalu ulangi.
        setMsg("Halaman kedaluwarsa, memuat ulang… centang lagi setelah terbuka.");
        setTimeout(() => location.reload(), 1500);
      }
    });
  };
  return (
    <span className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2 text-14">
        <input type="checkbox" onChange={(e) => boxes().forEach((b) => (b.checked = e.target.checked))} className="size-4" />
        Pilih semua
      </label>
      <button type="button" disabled={pending} onClick={jalan} className={`h-9 rounded-md px-3 text-14 font-medium disabled:opacity-50 ${balik ? "border" : "bg-destructive text-white"}`}>
        {balik ? "Pulihkan yang dipilih" : "Hapus yang dipilih"}
      </button>
      {msg && <span className="text-14 text-muted-foreground">{msg}</span>}
    </span>
  );
}

/** Kolom isi barcode (ketik / scan + Enter) untuk barang yang belum punya barcode. */
export function IsiBarcode({ id }: { id: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const simpan = () => {
    const v = ref.current?.value.trim() ?? "";
    if (!v) return;
    start(async () => {
      try {
        const r = await isiBarcodeAccurate(id, v);
        setMsg({ ok: r.ok, text: r.message });
        if (r.ok) router.refresh();
      } catch {
        setMsg({ ok: false, text: "Halaman kedaluwarsa, memuat ulang…" });
        location.reload();
      }
    });
  };
  return (
    <span className="mt-1 block font-sans">
      <span className="flex items-center gap-1">
        <input ref={ref} inputMode="numeric" placeholder="Isi / scan barcode" disabled={pending} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), simpan())} className="h-8 w-36 rounded-md border bg-background px-2 font-mono text-12" />
        <button type="button" onClick={simpan} disabled={pending} className="h-8 rounded-md border px-2 text-12 disabled:opacity-50">{pending ? "…" : "Simpan"}</button>
      </span>
      {msg && <span className={`block text-11 ${msg.ok ? "text-emerald-600" : "text-red-600"}`}>{msg.text}</span>}
    </span>
  );
}

type Var = { nama: string; upc: string; harga: string; stok: Record<string, string> };
const CABANG = ["Jogja", "Solo", "Semarang"];
const varKosong = (harga = ""): Var => ({ nama: "", upc: "", harga, stok: { Jogja: "", Solo: "", Semarang: "" } });
const angka = (v: string) => Number(v.replace(/\D/g, "")) || 0;

/** Tombol + form "Tambah produk": 1 produk, banyak varian (tiap varian = 1 barang Accurate), foto, stok awal per cabang, lalu pasang RFID per varian. */
export type AwalBarang = { name: string; fotoUrl: string | null; varian: { nama: string; upc: string; harga: number }[] };
export function TambahBarang({ awal }: { awal?: AwalBarang | null } = {}) {
  const router = useRouter();
  const [buka, setBuka] = useState(!!awal);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [dibuat, setDibuat] = useState<{ sku: string; name: string }[]>([]);
  const [vars, setVars] = useState<Var[]>(awal?.varian.length ? awal.varian.map((v) => ({ ...varKosong(String(v.harga)), nama: v.nama, upc: v.upc })) : [varKosong()]);
  const [foto, setFoto] = useState<File | null>(null);
  const ubah = (i: number, f: (v: Var) => Var) => setVars((vs) => vs.map((v, j) => (j === i ? f(v) : v)));
  const kirim = (fd: FormData) =>
    start(async () => {
      try {
        let f: { base64: string; mime: string } | null = null;
        if (foto) {
          const blob = await compressImage(foto, 1600, 0.8);
          const buf = new Uint8Array(await blob.arrayBuffer());
          let bin = "";
          for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
          f = { base64: btoa(bin), mime: blob.type || "image/jpeg" };
        }
        const r = await tambahProdukAccurate({
          name: String(fd.get("name") ?? ""),
          kategori: String(fd.get("kategori") ?? ""),
          satuan: String(fd.get("satuan") ?? ""),
          modal: angka(String(fd.get("modal") ?? "")),
          foto: f,
          fotoUrl: f ? null : (awal?.fotoUrl ?? null),
          varian: vars.map((v) => ({ nama: v.nama, upc: v.upc, harga: angka(v.harga), stok: Object.fromEntries(CABANG.map((c) => [c, angka(v.stok[c] ?? "")])) })),
        });
        setMsg({ ok: r.ok, text: r.message });
        if (r.dibuat?.length) setDibuat(r.dibuat);
        if (r.ok) { setBuka(false); setVars([varKosong()]); setFoto(null); router.refresh(); }
      } catch {
        setMsg({ ok: false, text: "Halaman kedaluwarsa, memuat ulang…" });
        location.reload();
      }
    });
  const f = "h-9 rounded-md border bg-background px-2 text-14";
  const sel = "h-8 w-full rounded-md border bg-background px-2 text-12";
  return (
    <div className="w-full space-y-2">
      {!buka && (
        <button type="button" onClick={() => { setBuka(true); setMsg(null); setDibuat([]); }} className="h-9 rounded-md bg-primary px-3 text-14 font-medium text-primary-foreground">+ Tambah produk</button>
      )}
      {buka && (
        <form action={kirim} className="space-y-3 rounded-lg border bg-card p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-14 sm:col-span-2">Nama produk<input name="name" required minLength={3} maxLength={90} defaultValue={awal?.name.slice(0, 90)} placeholder="Raket Yonex Ezone 98 Blast Blue" className={f} /></label>
            <label className="flex flex-col gap-1 text-14">Kategori<select name="kategori" required defaultValue="" className={f}><option value="" disabled>Pilih</option>{KATEGORI_ACC.map((k) => <option key={k}>{k}</option>)}</select></label>
            <label className="flex flex-col gap-1 text-14">Satuan<select name="satuan" defaultValue="PCS" className={f}>{SATUAN_ACC.map((k) => <option key={k}>{k}</option>)}</select></label>
            <label className="flex flex-col gap-1 text-14">Harga modal per barang (Rp)<input name="modal" inputMode="numeric" placeholder="Boleh kosong — nanti diisi Finance" className={f} /></label>
            <label className="flex flex-col gap-1 text-14">Foto produk{awal?.fotoUrl && !foto && <span className="flex items-center gap-2 text-12 text-muted-foreground">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={awal.fotoUrl} alt="" className="h-10 w-10 rounded object-cover" />Foto dari Produk Master (upload untuk ganti)</span>}<input type="file" accept="image/*" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} className="text-14" /></label>
          </div>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full min-w-[720px] text-12">
              <thead className="text-muted-foreground">
                <tr className="[&>th]:p-2 [&>th]:text-left">
                  <th>Varian (mis. G2 / 42 / Hitam)</th><th>Barcode / SKU</th><th>Harga jual</th>{CABANG.map((c) => <th key={c} className="w-20">Stok {c}</th>)}<th />
                </tr>
              </thead>
              <tbody>
                {vars.map((v, i) => (
                  <tr key={i} className="border-t [&>td]:p-2">
                    <td><input value={v.nama} onChange={(e) => ubah(i, (x) => ({ ...x, nama: e.target.value }))} placeholder={vars.length > 1 ? "Wajib" : "Kosong = tanpa varian"} className={sel} /></td>
                    <td><input value={v.upc} inputMode="numeric" onChange={(e) => ubah(i, (x) => ({ ...x, upc: e.target.value }))} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} placeholder="Scan / ketik" className={`${sel} font-mono`} /></td>
                    <td><input value={v.harga} inputMode="numeric" required onChange={(e) => ubah(i, (x) => ({ ...x, harga: e.target.value }))} placeholder="2999000" className={sel} /></td>
                    {CABANG.map((c) => (
                      <td key={c}><input value={v.stok[c]} inputMode="numeric" onChange={(e) => ubah(i, (x) => ({ ...x, stok: { ...x.stok, [c]: e.target.value } }))} placeholder="0" className={`${sel} text-right`} /></td>
                    ))}
                    <td>{vars.length > 1 && <button type="button" onClick={() => setVars((vs) => vs.filter((_, j) => j !== i))} className="text-red-600" aria-label="Hapus varian">✕</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" onClick={() => setVars((vs) => [...vs, varKosong(vs.at(-1)?.harga ?? "")])} className="h-8 rounded-md border px-3 text-12">+ Varian</button>
          <p className="text-12 text-muted-foreground">Tiap varian jadi 1 barang di Accurate bernama &quot;Nama produk - Varian&quot;. Stok awal dicatat sebagai saldo awal di gudang Accurate cabangnya. Tanpa harga modal, stok menunggu Finance mengisi modal di Modal Produk.</p>
          <div className="flex gap-2">
            <button type="submit" disabled={pending} className="h-9 rounded-md bg-primary px-4 text-14 font-medium text-primary-foreground disabled:opacity-50">{pending ? "Menyimpan ke Accurate…" : "Simpan ke Accurate"}</button>
            <button type="button" onClick={() => setBuka(false)} disabled={pending} className="h-9 rounded-md border px-4 text-14">Batal</button>
          </div>
        </form>
      )}
      {msg && <p className={`text-14 ${msg.ok ? "text-emerald-600" : "text-red-600"}`}>{msg.text}</p>}
      {dibuat.length > 0 && (
        <div className="rounded-lg border bg-card p-3 text-14">
          <p className="mb-2 font-medium">Pasang RFID per varian</p>
          <ul className="space-y-1">
            {dibuat.map((d) => (
              <li key={d.sku} className="flex flex-wrap items-center justify-between gap-2">
                <span>{d.name} <span className="font-mono text-12 text-muted-foreground">{d.sku}</span></span>
                <a href={`/channel/produk/tag?sku=${encodeURIComponent(d.sku)}`} target="_blank" rel="noreferrer" className="h-8 rounded-md border px-3 py-1 text-12">Pasang RFID</a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Edit stok per gudang (Jogja/Solo/Semarang) → Penyesuaian Persediaan di Accurate. */
export function EditStokAccurate({ id, stok }: { id: number; stok: Record<string, number> }) {
  const router = useRouter();
  const G = ["Gudang Jogja", "Gudang Solo", "Gudang Semarang"];
  const [buka, setBuka] = useState(false);
  const [v, setV] = useState<Record<string, string>>({});
  const [modal, setModal] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const simpan = () =>
    start(async () => {
      const target = Object.fromEntries(G.map((g) => [g, Number((v[g] ?? String(stok[g] ?? 0)).replace(",", "."))]));
      const r = await ubahStokAccurate(id, target, Number(modal.replace(/\D/g, "")) || undefined);
      setMsg({ ok: r.ok, text: r.message });
      if (r.ok) { setBuka(false); router.refresh(); }
    });
  if (!buka) return (
    <span className="block">
      <button type="button" onClick={() => { setBuka(true); setMsg(null); setV({}); }} className="mt-1 text-12 text-primary underline">Edit stok</button>
      {msg && <span className={`block text-12 ${msg.ok ? "text-emerald-600" : "text-red-600"}`}>{msg.text}</span>}
    </span>
  );
  return (
    <span className="mt-2 block space-y-2 rounded-md border bg-background p-2 text-12">
      <span className="grid grid-cols-3 gap-2">
        {G.map((g) => (
          <label key={g} className="flex flex-col gap-1">{g.replace("Gudang ", "")}
            <input value={v[g] ?? String(stok[g] ?? 0)} inputMode="decimal" onChange={(e) => setV((x) => ({ ...x, [g]: e.target.value }))} className="h-8 w-full rounded-md border bg-background px-2 text-right" />
          </label>
        ))}
      </span>
      <input value={modal} onChange={(e) => setModal(e.target.value)} inputMode="numeric" placeholder="Harga modal (opsional — kosong = Finance yang isi)" aria-label="Harga modal" className="h-8 w-full rounded-md border bg-background px-2" />
      <span className="flex gap-2">
        <button type="button" disabled={pending} onClick={simpan} className="h-8 rounded-md bg-primary px-3 font-medium text-primary-foreground disabled:opacity-50">{pending ? "Menyimpan…" : "Simpan ke Accurate"}</button>
        <button type="button" disabled={pending} onClick={() => setBuka(false)} className="h-8 rounded-md border px-3">Batal</button>
      </span>
      {msg && <span className={`block ${msg.ok ? "text-emerald-600" : "text-red-600"}`}>{msg.text}</span>}
      <span className="block text-muted-foreground">Selisih dicatat sebagai Penyesuaian Persediaan di Accurate.</span>
    </span>
  );
}

/** Finance isi harga modal → stok tertahan masuk Accurate. */
export function IsiModal({ id }: { id: number }) {
  const router = useRouter();
  const [v, setV] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="flex flex-col gap-1">
      <span className="flex gap-2">
        <input value={v} onChange={(e) => setV(e.target.value)} inputMode="numeric" placeholder="Harga modal (Rp)" aria-label="Harga modal" className="h-9 w-40 rounded-md border bg-background px-2 text-14" />
        <button type="button" disabled={pending || !v} onClick={() => start(async () => { const r = await isiModalProduk(id, Number(v.replace(/\D/g, ""))); setMsg({ ok: r.ok, text: r.message }); if (r.ok) router.refresh(); })} className="h-9 rounded-md bg-primary px-3 text-14 font-medium text-primary-foreground disabled:opacity-50">{pending ? "Menyimpan…" : "Simpan"}</button>
      </span>
      {msg && <span className={`text-12 ${msg.ok ? "text-emerald-600" : "text-red-600"}`}>{msg.text}</span>}
    </span>
  );
}

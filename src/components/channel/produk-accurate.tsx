"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { hapusProdukAccurate, isiBarcodeAccurate, tambahProdukAccurate } from "@/server/actions/produk-accurate";
import { KATEGORI_ACC, SATUAN_ACC } from "@/lib/produk-accurate";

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

/** Tombol + form "Tambah barang": barang baru langsung dibuat di Accurate. */
export function TambahBarang() {
  const router = useRouter();
  const [buka, setBuka] = useState(false);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const kirim = (fd: FormData) =>
    start(async () => {
      try {
        const r = await tambahProdukAccurate({ name: String(fd.get("name") ?? ""), kategori: String(fd.get("kategori") ?? ""), satuan: String(fd.get("satuan") ?? ""), harga: Number(String(fd.get("harga") ?? "").replace(/\D/g, "")), upc: String(fd.get("upc") ?? "") });
        setMsg({ ok: r.ok, text: r.message });
        if (r.ok) { setBuka(false); router.refresh(); }
      } catch {
        setMsg({ ok: false, text: "Halaman kedaluwarsa, memuat ulang…" });
        location.reload();
      }
    });
  const f = "h-9 rounded-md border bg-background px-2 text-14";
  return (
    <div className="w-full">
      {!buka && (
        <button type="button" onClick={() => { setBuka(true); setMsg(null); }} className="h-9 rounded-md bg-primary px-3 text-14 font-medium text-primary-foreground">+ Tambah barang</button>
      )}
      {buka && (
        <form action={kirim} className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-14 sm:col-span-2">Nama barang<input name="name" required minLength={3} maxLength={100} placeholder="Raket Yonex Ezone 98 - G2" className={f} /></label>
          <label className="flex flex-col gap-1 text-14">Kategori<select name="kategori" required defaultValue="" className={f}><option value="" disabled>Pilih</option>{KATEGORI_ACC.map((k) => <option key={k}>{k}</option>)}</select></label>
          <label className="flex flex-col gap-1 text-14">Satuan<select name="satuan" defaultValue="PCS" className={f}>{SATUAN_ACC.map((k) => <option key={k}>{k}</option>)}</select></label>
          <label className="flex flex-col gap-1 text-14">Harga jual (Rp)<input name="harga" required inputMode="numeric" placeholder="2999000" className={f} /></label>
          <label className="flex flex-col gap-1 text-14">Barcode (boleh kosong)<input name="upc" inputMode="numeric" placeholder="Scan / ketik" onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} className={`${f} font-mono`} /></label>
          <div className="flex gap-2 sm:col-span-2">
            <button type="submit" disabled={pending} className="h-9 rounded-md bg-primary px-4 text-14 font-medium text-primary-foreground disabled:opacity-50">{pending ? "Menyimpan ke Accurate…" : "Simpan ke Accurate"}</button>
            <button type="button" onClick={() => setBuka(false)} disabled={pending} className="h-9 rounded-md border px-4 text-14">Batal</button>
          </div>
        </form>
      )}
      {msg && <p className={`mt-2 text-14 ${msg.ok ? "text-emerald-600" : "text-red-600"}`}>{msg.text}</p>}
    </div>
  );
}

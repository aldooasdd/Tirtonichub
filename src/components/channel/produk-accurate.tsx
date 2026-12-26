"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { hapusProdukAccurate, isiBarcodeAccurate } from "@/server/actions/produk-accurate";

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

// Nama barang versi Accurate untuk barang Hub (Pasangkan Tag mencari pakai nama ini, bukan nama marketplace).
import data from "@/data/accurate-barang.json";

// ponytail: snapshot ekspor Accurate 21 Des 2026 (UPC/Barcode → Nama Barang, barang aktif). Ganti file JSON dengan ekspor baru bila Accurate berubah.
const PER_UPC = new Map(Object.entries(data as Record<string, string>));

/** Nama Accurate untuk barcode/UPC (= SKU Hub). */
export const namaAccUpc = (upc: string | null | undefined) => (upc ? PER_UPC.get(upc.trim().toLowerCase()) ?? null : null);

/** Nama Accurate untuk 1 grup barang: SKU = UPC Accurate → saran Cek SKU (UPC lalu nama) → HPP (dicocokkan nama). */
export function namaAccGrup(
  skus: string[],
  saran: { upc: string | null; nama: string | null }[],
  hpp: Map<string, string>,
  perUpc: (u: string | null) => string | null = namaAccUpc,
): string | null {
  for (const s of skus) { const n = perUpc(s); if (n) return n; }
  for (const s of saran) { const n = perUpc(s.upc) ?? s.nama?.trim(); if (n) return n; }
  for (const s of skus) { const n = hpp.get(s.toLowerCase()); if (n) return n; }
  return null;
}

/** Kata cari: huruf kecil, tanpa tanda baca ("-", "/", "(39)" → "39"). */
export const kataCari = (raw: string) => raw.toLowerCase().split(/[^\p{L}\p{N}.]+/u).map((w) => w.replace(/^\.+|\.+$/g, "")).filter(Boolean);

/** Skor 0–1 = porsi kata cari yang ada di teks. Nama Accurate & marketplace sering beda (warna, "Court", "Tenis"),
 *  jadi hasil cukup mirip tetap muncul. ponytail: ambang 0,6 + minimal 2 kata; naikkan kalau hasil terlalu ramai. */
export function skorCari(kata: string[], teks: string): number {
  if (!kata.length) return 0;
  const t = new Set(kataCari(teks));
  const cocok = kata.filter((w) => t.has(w) || [...t].some((x) => x.length > 3 && w.length > 3 && (x.startsWith(w) || w.startsWith(x)))).length;
  return cocok >= Math.min(2, kata.length) ? cocok / kata.length : 0;
}
export const AMBANG_CARI = 0.6;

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

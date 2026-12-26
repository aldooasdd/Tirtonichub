// Bentuk data Produk Accurate (dipakai sinkron server + tes).
export type ItemAcc = { id: number; no: string; name: string; upcNo?: string | null; unitPrice?: number | null; detailItemImage?: { fileName: string; seq?: number }[] | null };
export type Baris = { id: number; no: string; upc: string | null; name: string; harga: number | null; stok: Record<string, number>; fotoAcc: string | null };

/** Barang Accurate + stok per gudang → baris tabel. Foto = urutan pertama (seq terkecil). */
export function gabungAccurate(items: ItemAcc[], stok: { gudang: string; id: number; quantity: number }[]): Baris[] {
  const per = new Map<number, Record<string, number>>();
  for (const s of stok) (per.get(s.id) ?? per.set(s.id, {}).get(s.id)!)[s.gudang] = s.quantity;
  return items.map((i) => {
    const foto = [...(i.detailItemImage ?? [])].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))[0];
    return {
      id: i.id,
      no: i.no,
      upc: i.upcNo?.trim() || null,
      name: i.name.trim(),
      harga: i.unitPrice ? Math.round(i.unitPrice) : null,
      stok: per.get(i.id) ?? {},
      fotoAcc: foto?.fileName ?? null,
    };
  });
}

/** SKU yang dipakai Hub: barcode, atau Kode Barang Accurate bila barcode kosong. */
export const skuAcc = (p: { upc: string | null; no: string }) => p.upc ?? p.no;

/** Kategori & satuan barang di Accurate Tirtonic (26 Des 2026). ponytail: daftar tetap; tambah di sini kalau Accurate menambah kategori/satuan. */
export const KATEGORI_ACC = ["Raket", "Sepatu", "Senar", "Tas", "Apparel", "Aksesoris", "Grip dan Dampener", "Bola", "Merchandise Tirtonic", "Umum"] as const;
export const SATUAN_ACC = ["PCS", "PACK", "Paket", "ROLL", "TUBE"] as const;

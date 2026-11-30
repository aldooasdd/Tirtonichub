// Logika murni WMS (tanpa DB) — diuji di wms.test.ts.

/** Kode dari reader RFID (EPC 24 hex). Barcode/SKU biasa bukan EPC. */
export const isEpc = (code: string) => /^[0-9A-F]{24}$/i.test(code.trim());

/** Nomor dokumen: PREFIX-YYMMDD-001 (tanggal WIB). */
export function nomorDok(prefix: string, now: Date, urut: number): string {
  const d = new Date(now.getTime() + 7 * 3600_000).toISOString().slice(2, 10).replace(/-/g, "");
  return `${prefix}-${d}-${String(urut).padStart(3, "0")}`;
}

/** Hasil penerimaan transfer: DITERIMA kalau semua cocok, SELISIH kalau ada yang beda. */
export function statusTerima(items: { qtyKirim: number; qtyTerima: number }[]): "DITERIMA" | "SELISIH" {
  return items.every((i) => i.qtyKirim === i.qtyTerima) ? "DITERIMA" : "SELISIH";
}

/** Gabung baris dengan SKU sama (huruf besar/kecil diabaikan), qty dijumlah. */
export function gabungSku<T extends { sku: string; qty: number }>(rows: T[]): T[] {
  const m = new Map<string, T>();
  for (const r of rows) {
    const k = r.sku.trim().toLowerCase();
    const a = m.get(k);
    m.set(k, a ? { ...a, qty: a.qty + r.qty } : { ...r });
  }
  return [...m.values()];
}

export const STATUS_TRF: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "Draft", cls: "bg-muted text-muted-foreground" },
  DIKIRIM: { label: "Dalam perjalanan", cls: "bg-amber-500/15 text-amber-700" },
  DITERIMA: { label: "Diterima", cls: "bg-emerald-500/15 text-emerald-700" },
  SELISIH: { label: "Selisih", cls: "bg-destructive/15 text-destructive" },
  BATAL: { label: "Batal", cls: "bg-muted text-muted-foreground line-through" },
};

export const STATUS_OPN: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "Sedang dihitung", cls: "bg-amber-500/15 text-amber-700" },
  MENUNGGU: { label: "Menunggu persetujuan", cls: "bg-sky-500/15 text-sky-700" },
  DISETUJUI: { label: "Disetujui", cls: "bg-emerald-500/15 text-emerald-700" },
  BATAL: { label: "Batal", cls: "bg-muted text-muted-foreground line-through" },
};

/** Cek packing: hasil scan vs isi pesanan. kurang = belum lengkap, lebih = kelebihan scan. */
export function cekPacking(harus: { sku: string; qty: number }[], scan: Record<string, number>) {
  const kurang = harus.filter((h) => (scan[h.sku.toLowerCase()] ?? 0) < h.qty);
  const lebih = harus.filter((h) => (scan[h.sku.toLowerCase()] ?? 0) > h.qty);
  return { kurang, lebih, beres: !kurang.length && !lebih.length };
}

export const DOK: Record<string, { prefix: string; judul: string; pihak: string; ref: string }> = {
  TERIMA: { prefix: "TRM", judul: "Barang Masuk", pihak: "Supplier", ref: "No. faktur / surat jalan" },
  RETUR_JUAL: { prefix: "RTJ", judul: "Retur dari Pembeli", pihak: "Pembeli", ref: "No. pesanan / nota" },
  RETUR_BELI: { prefix: "RTB", judul: "Retur ke Supplier", pihak: "Supplier", ref: "No. faktur" },
};

/** Gerak stok dari 1 baris dokumen: TERIMA/RETUR_JUAL hanya yang baik masuk stok, RETUR_BELI keluar semua. */
export function deltaDok(jenis: string, qty: number, rusak: number): number {
  if (jenis === "RETUR_BELI") return -qty;
  return Math.max(0, qty - rusak);
}

/** Tanggal n hari lalu, YYYY-MM-DD (WIB). */
export const hariLalu = (n: number) => new Date(Date.now() + 7 * 3600_000 - n * 86400_000).toISOString().slice(0, 10);

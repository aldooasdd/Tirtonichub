// Hitungan affiliator (murni, dites di afiliasi.test.ts).

/** Harga affiliator = harga web − diskon khusus % (dibulatkan ke rupiah). */
export const hargaAfiliator = (hargaWeb: number, diskon: number) => Math.round((hargaWeb * (100 - Math.min(100, Math.max(0, diskon)))) / 100);

export type BarisJual = { qty: number; hargaJual: number; hargaAfiliator: number };

/** Validasi harga jual (≥ harga affiliator) lalu untung = Σ (jual − affiliator) × qty. */
export function hitungUntung(baris: BarisJual[]): { ok: true; subtotal: number; untung: number } | { ok: false; error: string } {
  for (const b of baris) {
    if (!(b.qty >= 1) || !Number.isInteger(b.qty)) return { ok: false, error: "Jumlah barang tidak valid." };
    if (!(b.hargaJual >= b.hargaAfiliator)) return { ok: false, error: "Harga jual tidak boleh di bawah harga affiliator." };
  }
  return {
    ok: true,
    subtotal: baris.reduce((s, b) => s + b.hargaJual * b.qty, 0),
    untung: baris.reduce((s, b) => s + (b.hargaJual - b.hargaAfiliator) * b.qty, 0),
  };
}

export const STATUS_AFILIASI: Record<string, string> = { PENDING: "Menunggu bayar", PAID: "Dibayar", SHIPPED: "Dikirim", DELIVERED: "Selesai", CANCELLED: "Batal" };

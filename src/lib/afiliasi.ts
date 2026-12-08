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

type PesananRingkas = { createdAt: Date; status: string; untung: number; subtotal: number; dibayarAt: Date | null; withdrawId: string | null; items: unknown };
const qtyOf = (items: unknown) => (Array.isArray(items) ? items.reduce((s: number, i: { qty?: number }) => s + (Number(i?.qty) || 0), 0) : 0);
const hariWib = (d: Date) => new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

/** Ringkasan dashboard affiliator: grafik harian 90 hari (barang terjual & untung, tanpa batal) + saldo, total penjualan, payout sebelumnya. */
export function ringkasAfiliasi(rows: PesananRingkas[], now = new Date()) {
  const hari: { tgl: string; terjual: number; untung: number }[] = [];
  for (let i = 89; i >= 0; i--) hari.push({ tgl: hariWib(new Date(now.getTime() - i * 86_400_000)), terjual: 0, untung: 0 });
  const idx = new Map(hari.map((h, i) => [h.tgl, i]));
  for (const r of rows) {
    if (r.status === "CANCELLED") continue;
    const i = idx.get(hariWib(r.createdAt));
    if (i === undefined) continue;
    hari[i].terjual += qtyOf(r.items);
    hari[i].untung += r.untung;
  }
  const dibayar = rows.filter((r) => r.dibayarAt);
  const terakhir = dibayar.reduce<string | null>((m, r) => (m && m > hariWib(r.dibayarAt!) ? m : hariWib(r.dibayarAt!)), null);
  return {
    hari,
    // saldo = komisi pesanan yang barangnya sudah sampai (DELIVERED), belum ditarik & belum diajukan withdraw; total penjualan = Σ harga jual affiliator (tanpa batal)
    saldo: rows.filter((r) => r.status === "DELIVERED" && !r.dibayarAt && !r.withdrawId).reduce((s, r) => s + r.untung, 0),
    tertahan: rows.filter((r) => r.status === "PAID" || r.status === "SHIPPED").reduce((s, r) => s + r.untung, 0), // sudah dibayar, barang belum sampai
    diproses: rows.filter((r) => r.withdrawId && !r.dibayarAt).reduce((s, r) => s + r.untung, 0), // withdraw menunggu transfer
    totalPenjualan: rows.filter((r) => r.status !== "CANCELLED").reduce((s, r) => s + r.subtotal, 0),
    prevPayout: dibayar.filter((r) => hariWib(r.dibayarAt!) === terakhir).reduce((s, r) => s + r.untung, 0),
  };
}

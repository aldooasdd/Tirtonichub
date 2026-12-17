// Harga toko kasir dari ekspor "Barang & Jasa" Accurate (Def. Hrg. Jual Satuan #1).
// Pencocokan ke SKU Hub: UPC/Barcode Accurate = SKU Hub → pasangan HPP (kode Accurate ↔ SKU, status OK) → kode Accurate = SKU Hub.
export type Sel = string | number | null;
export type BarangAcc = { kode: string; nama: string; upc: string; harga: number };

const teks = (v: Sel) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());
const angka = (v: Sel) => (typeof v === "number" ? v : Number(String(v ?? "").replace(/,/g, "")) || 0);

/** Baris sheet ekspor daftar barang → barang berharga > 0 (header dicari dari sel "Kode Barang"). */
export function bacaDaftarBarang(rows: Sel[][]): BarangAcc[] {
  const h = rows.findIndex((r) => r.some((c) => teks(c) === "Kode Barang") && r.some((c) => teks(c).startsWith("Def. Hrg. Jual")));
  if (h < 0) return [];
  const col = (n: string) => rows[h].findIndex((c) => teks(c) === n);
  const [k, n, u, p, na] = [col("Kode Barang"), col("Nama Barang"), col("UPC/Barcode"), col("Def. Hrg. Jual Satuan #1"), col("Non Aktif")];
  if (k < 0 || p < 0) return [];
  const out: BarangAcc[] = [];
  for (const r of rows.slice(h + 1)) {
    const kode = teks(r[k]);
    const harga = Math.round(angka(r[p]));
    if (!kode || harga <= 0) continue;
    if (na >= 0 && /^(ya|yes|true|1)$/i.test(teks(r[na]))) continue;
    out.push({ kode, nama: n >= 0 ? teks(r[n]) : "", upc: u >= 0 ? teks(r[u]) : "", harga });
  }
  return out;
}

/** → { sku Hub (huruf kecil): harga }. hubSku = semua SKU Hub (huruf kecil); hpp = kode Accurate → SKU Hub (pasangan OK). */
export function petakanHarga(list: BarangAcc[], hubSku: Set<string>, hpp: Map<string, string>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const b of list) {
    const upc = b.upc.toLowerCase();
    const sku = (upc && hubSku.has(upc) && upc) || hpp.get(b.kode) || (hubSku.has(b.kode.toLowerCase()) ? b.kode.toLowerCase() : "");
    if (sku && !(sku in out)) out[sku] = b.harga;
  }
  return out;
}

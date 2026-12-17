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

export type StokAcc = { kode: string; nama: string; upc: string; gudang: string; qty: number };
/** Ekspor "Dengan saldo": 1 baris per barang per gudang (Gudang Saldo Awal, Kuantitas Saldo Awal = stok per tanggal ekspor). */
export function bacaStok(rows: Sel[][]): StokAcc[] {
  const h = rows.findIndex((r) => r.some((c) => teks(c) === "Kode Barang") && r.some((c) => teks(c) === "Gudang Saldo Awal"));
  if (h < 0) return [];
  const col = (n: string) => rows[h].findIndex((c) => teks(c) === n);
  const [k, n, u, g, q, na] = [col("Kode Barang"), col("Nama Barang"), col("UPC/Barcode"), col("Gudang Saldo Awal"), col("Kuantitas Saldo Awal"), col("Non Aktif")];
  const out: StokAcc[] = [];
  for (const r of rows.slice(h + 1)) {
    const kode = teks(r[k]);
    if (!kode) continue;
    if (na >= 0 && /^(ya|yes|true|1)$/i.test(teks(r[na]))) continue;
    out.push({ kode, nama: n >= 0 ? teks(r[n]) : "", upc: u >= 0 ? teks(r[u]) : "", gudang: teks(r[g]), qty: angka(r[q]) });
  }
  return out;
}

/** Gudang Accurate → id cabang Hub lewat kata nama cabang ("Gudang Jogja" → cabang berlabel Jogja). Lainnya (FOC, Transit) diabaikan. */
export function cabangDari(gudang: string, toko: { id: string; label: string }[]): string | null {
  const kata = gudang.toLowerCase().split(/[^a-z0-9]+/);
  const c = toko.filter((t) => kata.includes(t.label.toLowerCase()));
  return c.length === 1 ? c[0].id : null;
}

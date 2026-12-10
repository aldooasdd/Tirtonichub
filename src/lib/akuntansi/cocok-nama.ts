// Cocokkan nama barang Accurate ↔ nama produk + varian Hub (nama marketplace panjang, penuh kata kunci).
// Skor = bagian kata Accurate yang ada di nama Hub. Angka & kata varian Hub wajib ada di nama Accurate,
// supaya ukuran / warna / berat tidak tertukar.

const BUANG = new Set(["tenis", "tennis", "original", "ori", "orginal", "racket", "raket", "racquet", "dan", "dengan", "untuk", "the", "isi", "pcs", "warna", "ukuran", "size", "varian", "model", "tipe", "type", "bnib", "new", "baru"]);

export const kata = (s: string) =>
  s
    .toLowerCase()
    .replace(/(\d),(\d)/g, "$1.$2")
    .split(/[^a-z0-9.]+/)
    .map((w) => w.replace(/^\.+|\.+$/g, ""))
    .filter((w) => w && !BUANG.has(w));
// Kata pembeda varian: kalau ada di nama Accurate tapi tidak di Hub, pasti barang lain (Black ≠ Green, Alu Power ≠ Alu Power Soft).
const PEMBEDA = new Set("hitam black putih white merah red biru blue hijau green kuning yellow pink orange oranye ungu purple violet abu grey gray navy silver gold emas coklat brown cream krem beige tosca mint lime peach soft lite light pro junior jr women men wanita pria kids anak".split(" "));
const angka = (w: string[]) => w.filter((x) => /\d/.test(x));

export type Acc = { kode: string; nama: string; hpp: number };
export type Hub = { sku: string; nama: string; varian: string | null };
export type Cocok = { sku: string; hub: string; acc: Acc; skor: number; ragu: boolean } | null;

export function siapkan(acc: Acc[]) {
  const daftar = acc.map((a) => ({ a, w: new Set(kata(a.nama)) }));
  const indeks = new Map<string, number[]>();
  daftar.forEach((d, i) => d.w.forEach((w) => indeks.set(w, [...(indeks.get(w) ?? []), i])));
  return { daftar, indeks };
}

/** Kandidat terbaik untuk satu varian Hub. ragu = skor sedang atau ada kandidat lain yang sama kuat. */
export function cocokkan(h: Hub, idx: ReturnType<typeof siapkan>): Cocok {
  const wNama = new Set(kata(h.nama));
  const wVarian = kata(h.varian ?? "");
  const semua = new Set([...wNama, ...wVarian]);
  const kandidat = new Set<number>();
  for (const w of semua) for (const i of idx.indeks.get(w) ?? []) kandidat.add(i);
  let best: { i: number; skor: number } | null = null;
  let kedua = 0;
  for (const i of kandidat) {
    const { w } = idx.daftar[i];
    if (!w.size) continue;
    // Varian Hub (warna/ukuran) dan semua angka di kedua sisi harus sama.
    if (wVarian.some((x) => !w.has(x))) continue;
    if (angka([...w]).some((x) => !semua.has(x))) continue;
    if ([...w].some((x) => PEMBEDA.has(x) && !semua.has(x))) continue;
    const kena = [...w].filter((x) => semua.has(x)).length;
    // Nama Accurate ringkas: hampir semua katanya harus ada di nama Hub. Sedikit bonus bila nama Hub juga ringkas.
    const skor = (kena / w.size) * 0.9 + (kena / semua.size) * 0.1;
    if (!best || skor > best.skor) {
      kedua = best?.skor ?? kedua;
      best = { i, skor };
    } else if (skor > kedua) kedua = skor;
  }
  if (!best || best.skor < 0.7) return null;
  const skor = Math.round(best.skor * 100) / 100;
  return { sku: h.sku, hub: `${h.nama}${h.varian ? ` · ${h.varian}` : ""}`, acc: idx.daftar[best.i].a, skor, ragu: idx.daftar[best.i].w.size !== [...idx.daftar[best.i].w].filter((x) => semua.has(x)).length || kedua >= best.skor - 0.02 };
}

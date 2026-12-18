// Cari produk yang disebut di isi chat: cocokkan kata pembeda nama produk (kata yang jarang dipakai produk lain).
// ponytail: pencocokan kata, bukan AI. Salah tebak warna/varian mungkin (dipilih nama terpendek); cukup untuk peringkat per bulan.

const UMUM = new Set(
  "sepatu tenis tennis padel pickleball badminton shoes shoe raket racket racquet racquets tas bag original ori bnib baru new unisex men mens women womens pria wanita dan untuk with the of for grip senar string strings bola ball balls kaos baju shirt tee celana short shorts topi cap hat kaus kaki socks sock size ukuran warna color ready stock murah promo sale garansi resmi tirtonic store toko official".split(" "),
);
export const kata = (t: string) =>
  t.toLowerCase().replace(/[^a-z0-9.]+/g, " ").split(" ").map((w) => w.replace(/^\.+|\.+$/g, "")).filter((w) => w.length >= 2 && !UMUM.has(w));

export type Produk = { key: string; label: string };
export type Indeks = { pembeda: Map<string, string[]>; jumlah: Map<string, number>; panjang: Map<string, number> };

/** Kata pembeda = muncul di ≤ maxDf produk. */
export function indeks(list: Produk[], maxDf = 40): Indeks {
  const df = new Map<string, string[]>();
  const tok = new Map<string, Set<string>>();
  for (const p of list) {
    const s = new Set(kata(p.label));
    tok.set(p.key, s);
    for (const w of s) (df.get(w) ?? df.set(w, []).get(w)!).push(p.key);
  }
  const pembeda = new Map([...df].filter(([, ks]) => ks.length <= maxDf));
  const jumlah = new Map<string, number>();
  for (const [k, s] of tok) jumlah.set(k, [...s].filter((w) => pembeda.has(w)).length);
  return { pembeda, jumlah, panjang: new Map([...tok].map(([k, s]) => [k, s.size])) };
}

/** Produk yang paling cocok dengan teks: ≥2 kata pembeda cocok & ≥ separuh kata pembedanya. Seri → nama terpendek. */
export function cocok(ix: Indeks, teks: string): string | null {
  const skor = new Map<string, number>();
  for (const w of new Set(kata(teks))) for (const k of ix.pembeda.get(w) ?? []) skor.set(k, (skor.get(k) ?? 0) + 1);
  let best: string | null = null, bf = 0;
  for (const [k, n] of skor) {
    const total = ix.jumlah.get(k) ?? 0;
    if (n < 2 || !total || n / total < 0.5) continue;
    const f = n / total;
    if (f > bf || (f === bf && best && (ix.panjang.get(k) ?? 99) < (ix.panjang.get(best) ?? 99))) { best = k; bf = f; }
  }
  return best;
}

/** Nama orang untuk cocok kasar nota tanpa nomor: huruf kecil, ≥ 4 huruf. */
export const namaKunci = (n: string | null | undefined) => {
  const s = (n ?? "").toLowerCase().replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim();
  return s.length >= 4 ? s : null;
};

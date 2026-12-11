// Status WA harian: aturan pemilihan konten (murni, tanpa DB) — dokumen "Rekomendasi Konten Status Harian WhatsApp Tirtonic".
// 10 konten per Order Specialist per hari (isi beda antar OS), diisi per slot berurutan; slot kosong → jenis berikutnya; kurang → isi produk terlaris/baru/stok banyak/terlama.

export type Jenis =
  | "PROMO" | "RESTOCK" | "STOK_TIPIS" | "CUCI"
  | "DITANYA" | "TERLARIS" | "BARU"
  | "PAKET" | "MURAH"
  | "TESTIMONI" | "TIPS"
  | "STOK_BANYAK" | "LAMA";

export const LABEL: Record<Jenis, string> = {
  PROMO: "PROMO", RESTOCK: "RESTOCK!", STOK_TIPIS: "STOK TINGGAL SEDIKIT", CUCI: "CUCI GUDANG",
  DITANYA: "PALING BANYAK DITANYA", TERLARIS: "TERLARIS", BARU: "BARU MASUK",
  PAKET: "PAKET HEMAT", MURAH: "DI BAWAH RP500 RIBU",
  TESTIMONI: "KATA MEREKA", TIPS: "TIPS TENIS",
  STOK_BANYAK: "READY STOCK", LAMA: "MASIH TERSEDIA",
};

/** key = produkKey (produk) atau "m:<id>" (materi tanpa produk). kategori/teks untuk tema & batas per kategori. */
export type Kandidat = { jenis: Jenis; key: string; produk: boolean; kategori: string | null; teks: string; harga: number | null; sepatuSedikit?: boolean };

type Slot = { n: number; jenis: Jenis[]; unggulan?: boolean; tema?: boolean };
export const SLOT: Slot[] = [
  { n: 2, jenis: ["PROMO", "RESTOCK", "STOK_TIPIS", "CUCI"] }, // Pemicu
  { n: 3, jenis: ["DITANYA", "TERLARIS", "BARU"], unggulan: true }, // Produk unggulan (GA4 "paling dilihat" belum ada datanya)
  { n: 2, jenis: ["PAKET", "MURAH"] }, // Terjangkau
  { n: 2, jenis: ["TESTIMONI"] }, // Kepercayaan
  { n: 1, jenis: [], tema: true }, // Tema hari
];
const ISI: Jenis[] = ["TERLARIS", "BARU", "STOK_BANYAK", "LAMA", "MURAH"];

/** Tema mingguan (0 = Minggu). re = kategori/nama produk; jenis = jenis yang diutamakan. */
export const TEMA: { nama: string; jenis: Jenis[]; re?: RegExp }[] = [
  { nama: "Apparel", jenis: ["TERLARIS", "BARU", "PAKET", "STOK_BANYAK"], re: /apparel|baju|kaos|shirt|polo|celana|short|skirt|rok|dress|jaket|hoodie/i },
  { nama: "Produk baru minggu ini", jenis: ["BARU", "RESTOCK", "TESTIMONI"] },
  { nama: "Raket", jenis: ["TERLARIS", "PAKET", "BARU", "STOK_BANYAK"], re: /raket|racket|racquet/i },
  { nama: "Sepatu", jenis: ["DITANYA", "STOK_TIPIS", "TERLARIS", "BARU", "STOK_BANYAK"], re: /sepatu|shoe/i },
  { nama: "Tas", jenis: ["PROMO", "TERLARIS", "BARU", "STOK_BANYAK"], re: /\btas\b|\bbag\b|backpack/i },
  { nama: "Promo akhir pekan", jenis: ["PROMO", "CUCI", "MURAH"] },
  { nama: "Testimoni & suasana toko", jenis: ["TESTIMONI", "TERLARIS"] },
];

// Hanya sepatu, raket, apparel & tas. Jenis = kata kunci yang muncul PALING AWAL di nama
// ("Tas Raket …" → tas, "Overgrip Raket …" → grip → tidak masuk), sama seperti detectKategori tirtonic.com.
const JENIS_PRODUK: [RegExp, boolean][] = [
  [/kaos kaki|\bsocks?\b/i, false],
  [/senar|\bstrings?\b|grip|\bbola\b|\bballs?\b|dampener|peredam|wristband|headband|\btopi\b|\bcap\b|visor|handuk|towel/i, false],
  [/sepatu|\bshoes?\b/i, true],
  [/raket|racket|racquet/i, true],
  [/baju|kaos|t-?shirt|\btee\b|jersey|celana|\bshorts?\b|pants|polo|jaket|jacket|hoodie|dress|\brok\b|skirt|skort|apparel|aparel/i, true],
  [/\btas\b|\bbags?\b|backpack/i, true],
];
export function produkStatus(nama: string, kategori?: string | null): boolean {
  let best: { i: number; ok: boolean } | null = null;
  for (const [re, ok] of JENIS_PRODUK) {
    const m = re.exec(nama);
    if (m && (!best || m.index < best.i)) best = { i: m.index, ok };
  }
  if (best) return best.ok;
  return !!kategori && JENIS_PRODUK.some(([re, ok]) => ok && re.test(kategori));
}

export const MAKS_KATEGORI = 3; // dokumen: maks 2 per paket 5 konten → 3 untuk 10 konten
const MAHAL = 1_500_000;

/** pools: kandidat per jenis, sudah urut prioritas. terpakai: produk yang tampil 7 hari terakhir (tidak diulang). */
export function susunPaket(pools: Partial<Record<Jenis, Kandidat[]>>, hari: number, terpakai: Set<string>, jumlah = 10): Kandidat[] {
  const out: Kandidat[] = [];
  const dipakai = new Set(terpakai);
  const perKategori = new Map<string, number>();
  const boleh = (k: Kandidat, unggulan = false) =>
    !dipakai.has(k.key) && !(unggulan && k.sepatuSedikit) && !(k.kategori && (perKategori.get(k.kategori) ?? 0) >= MAKS_KATEGORI);
  const ambil = (k: Kandidat) => {
    out.push(k);
    dipakai.add(k.key);
    if (k.kategori) perKategori.set(k.kategori, (perKategori.get(k.kategori) ?? 0) + 1);
  };
  const pertama = (jenis: Jenis[], syarat: (k: Kandidat) => boolean) => {
    for (const j of jenis) for (const k of pools[j] ?? []) if (syarat(k)) return k;
    return null;
  };

  for (const s of SLOT) {
    if (out.length >= jumlah) break;
    const target = Math.min(out.length + s.n, jumlah);
    if (s.tema) {
      const t = TEMA[hari] ?? TEMA[0];
      const k = pertama(t.jenis, (x) => boleh(x) && (!t.re || t.re.test(`${x.kategori ?? ""} ${x.teks}`)));
      if (k) ambil(k);
      continue;
    }
    const mulai = out.length;
    // Produk unggulan: usahakan satu produk ≥ Rp1,5 juta.
    if (s.unggulan) {
      const k = pertama(s.jenis, (x) => boleh(x, true) && (x.harga ?? 0) >= MAHAL);
      if (k) ambil(k);
    }
    // Putaran 1: satu per jenis supaya bervariasi; putaran 2: isi sisa slot.
    for (const satuPerJenis of [true, false])
      for (const j of s.jenis) {
        if (satuPerJenis && out.slice(mulai).some((x) => x.jenis === j)) continue;
        for (const k of pools[j] ?? []) {
          if (out.length >= target) break;
          if (!boleh(k, s.unggulan)) continue;
          ambil(k);
          if (satuPerJenis) break;
        }
      }
  }
  for (const j of ISI)
    for (const k of pools[j] ?? []) {
      if (out.length >= jumlah) return out;
      if (boleh(k)) ambil(k);
    }
  return out;
}

export const rupiah = (n: number) => "Rp" + new Intl.NumberFormat("id-ID").format(n);



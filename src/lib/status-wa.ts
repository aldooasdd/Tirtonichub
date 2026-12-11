// Status WA harian: aturan pemilihan konten (murni, tanpa DB) — dokumen "Rekomendasi Konten Status Harian WhatsApp Tirtonic".
// 10 konten per cabang per hari, diisi per slot berurutan; slot kosong → jenis berikutnya; kurang → isi produk terlaris/baru/stok banyak/terlama.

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
  { n: 2, jenis: ["TESTIMONI", "TIPS"] }, // Kepercayaan
  { n: 1, jenis: [], tema: true }, // Tema hari
];
const ISI: Jenis[] = ["TERLARIS", "BARU", "STOK_BANYAK", "LAMA", "MURAH"];

/** Tema mingguan (0 = Minggu). re = kategori/nama produk; jenis = jenis yang diutamakan. */
export const TEMA: { nama: string; jenis: Jenis[]; re?: RegExp }[] = [
  { nama: "Tips tenis", jenis: ["TIPS", "PAKET", "TERLARIS"] },
  { nama: "Produk baru minggu ini", jenis: ["BARU", "RESTOCK", "TESTIMONI"] },
  { nama: "Raket", jenis: ["TERLARIS", "PAKET", "BARU", "STOK_BANYAK"], re: /raket|racket|racquet/i },
  { nama: "Sepatu", jenis: ["DITANYA", "STOK_TIPIS", "TERLARIS", "BARU", "STOK_BANYAK"], re: /sepatu|shoe/i },
  { nama: "Senar & jasa pasang senar", jenis: ["PROMO", "PAKET", "TERLARIS", "STOK_BANYAK", "TIPS"], re: /senar|string|grip/i },
  { nama: "Promo akhir pekan", jenis: ["PROMO", "CUCI", "MURAH"] },
  { nama: "Testimoni & suasana toko", jenis: ["TESTIMONI", "TERLARIS"] },
];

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

/** Caption sesuai template dokumen. link sudah ber-UTM. */
export function caption(j: Jenis, d: { nama: string; harga?: string | null; hargaNormal?: string | null; stok?: number; cabang: string; link: string; isi?: string | null; nama2?: string | null; kota?: string | null; akhir?: string | null }): string {
  switch (j) {
    case "BARU": return `Baru masuk! ${d.nama} — ${d.harga}. 100% original. Cek ukuran & stok: ${d.link}`;
    case "STOK_TIPIS": return `Tinggal ${d.stok} pcs! ${d.nama}. Amankan sebelum habis: ${d.link}`;
    case "PROMO": return `PROMO${d.akhir ? ` s.d. ${d.akhir}` : ""}: ${d.nama} jadi ${d.harga}${d.hargaNormal ? ` (dari ${d.hargaNormal})` : ""}. ${d.link}`;
    case "TERLARIS": return `Paling laris minggu ini di Tirtonic ${d.cabang}: ${d.nama} — ${d.harga}. 100% original. Cek stok: ${d.link}`;
    case "RESTOCK": return `RESTOCK! ${d.nama} sudah tersedia lagi. Kemarin cepat habis, amankan ukuranmu: ${d.link}`;
    case "DITANYA": return `Paling banyak ditanyakan minggu ini: ${d.nama} — ${d.harga}. Tanya ukuran & stok langsung: ${d.link}`;
    case "PAKET": return `PAKET HEMAT: ${d.nama} cukup ${d.harga}${d.hargaNormal ? ` (dari ${d.hargaNormal})` : ""}${d.akhir ? `. Berlaku s.d. ${d.akhir}` : ""}: ${d.link}`;
    case "MURAH": return `Perlengkapan tenis di bawah Rp500 ribu: ${d.nama} — ${d.harga}. Cocok untuk kado: ${d.link}`;
    case "CUCI": return `CUCI GUDANG ${d.nama}: ${d.harga}${d.hargaNormal ? ` (dari ${d.hargaNormal})` : ""}. Stok terbatas: ${d.link}`;
    case "TESTIMONI": return `"${d.isi}" — ${[d.nama2, d.kota].filter(Boolean).join(", ")}. Terima kasih sudah belanja di Tirtonic! ${d.link}`;
    case "TIPS": return `${d.isi ?? d.nama} ${d.link}`;
    case "STOK_BANYAK": return `Ready stock di Tirtonic ${d.cabang}: ${d.nama} — ${d.harga}. 100% original. Cek ukuran: ${d.link}`;
    case "LAMA": return `Masih tersedia: ${d.nama} — ${d.harga}. 100% original. Lihat detailnya: ${d.link}`;
  }
}

/** Tips bawaan (bergilir per hari) bila Studio belum mengisi tips sendiri. */
export const TIPS_BAWAAN: { judul: string; isi: string }[] = [
  { judul: "Senar sudah lebih dari 3 bulan?", isi: "Senar sudah lebih dari 3 bulan? Saatnya ganti. Jasa pasang senar di Jogja, Solo & Semarang." },
  { judul: "Cara memilih berat raket", isi: "Pemula? Pilih raket 260–285 gram supaya ayunan ringan dan tidak cepat pegal. Konsultasi gratis di toko:" },
  { judul: "Rawat sepatu tenismu", isi: "Lepas insole dan angin-anginkan sepatu setelah main supaya awet dan tidak bau. Cek sepatu tenis kami:" },
  { judul: "Ganti overgrip rutin", isi: "Overgrip licin bikin raket mudah lepas. Ganti tiap 2–4 minggu kalau rutin main." },
  { judul: "Tension senar yang pas", isi: "Tension lebih rendah = lebih bertenaga, lebih tinggi = lebih terkontrol. Tanya stringer kami untuk tension yang pas." },
];

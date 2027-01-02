// Insight Artikel (Media › Insight Artikel): bentuk data dari tirtonic.com (GET /api/hub?type=artikel-insight,
// dibuat di repo web: src/lib/artikel-insight.ts) + kalimat saran otomatis. Murni, diuji di artikel-insight.test.ts.

export type Hitung = { label: string; n: number };

export type Ringkas = {
  kunjungan: number;
  pengunjung: number;
  sumber: Hitung[];
  kota: Hitung[];
  provinsi: Hitung[];
  perangkat: Hitung[];
  baca: { median: number; rata: number; terukur: number; bucket: Hitung[]; tuntas: number };
  scroll: Hitung[];
  klikProduk: number;
  bukaKatalog: number;
  bukaTopik: number;
  produk: { id: string; nama: string; href: string; n: number; topik: boolean }[];
  harian: { tgl: string; n: number }[];
};

export type ArtikelWeb = Ringkas & { id: string; judul: string; href: string; tanggal: string; tag: string | null; views: number; estimasiDetik: number };
export type InsightWeb = { hari: number; sejak: string; dibuat: string; total: Ringkas; artikel: ArtikelWeb[] };

/** "1 mnt 40 dtk" / "45 dtk". */
export function durasi(detik: number): string {
  const d = Math.max(0, Math.round(detik));
  if (d < 60) return `${d} dtk`;
  const m = Math.floor(d / 60), s = d % 60;
  return s ? `${m} mnt ${s} dtk` : `${m} mnt`;
}

/** Persen bulat; "–" bila pembagi 0. */
export const persen = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "–");

/** Path artikel dari URL penuh ("https://www.tirtonic.com/articles/x" → "x"). */
export const slugDariHref = (href: string) => /\/articles\/([^/?#]+)/.exec(href)?.[1] ?? "";

const MIN_DATA = 20;

/** Kalimat saran dari angka pelacak (total atau satu artikel). Urut dari yang paling penting. */
export function saranInsight(r: Ringkas, estimasiDetik?: number): string[] {
  const out: string[] = [];
  const n = r.kunjungan;
  if (!n) return ["Belum ada kunjungan yang tercatat pada rentang ini."];
  if (n < MIN_DATA) out.push(`Data masih sedikit (${n} kunjungan). Jadikan gambaran awal, belum untuk kesimpulan.`);

  const top = r.sumber[0];
  if (top) out.push(`Asal terbesar: ${top.label} (${persen(top.n, n)} kunjungan).`);
  const langsung = r.sumber.find((s) => s.label === "Langsung")?.n ?? 0;
  if (langsung / n >= 0.4)
    out.push(`${persen(langsung, n)} kunjungan tanpa asal jelas (biasanya dibuka dari WhatsApp/Instagram). Bagikan link dengan akhiran ?src=wa atau ?src=ig supaya asalnya tercatat.`);
  const ai = r.sumber.filter((s) => ["ChatGPT", "Perplexity", "Gemini", "Copilot", "Claude"].includes(s.label)).reduce((t, s) => t + s.n, 0);
  if (ai > 0) out.push(`${ai} kunjungan datang dari asisten AI (ChatGPT/Perplexity/Gemini dll.).`);

  const kota = r.kota.find((k) => k.label !== "Tidak diketahui");
  if (kota) out.push(`Pembaca terbanyak dari ${kota.label} (${persen(kota.n, n)}).`);

  if (r.baca.terukur) {
    const vs = estimasiDetik ? `, sekitar ${persen(r.baca.median, estimasiDetik)} dari perkiraan waktu baca ${durasi(estimasiDetik)}` : "";
    out.push(`Lama baca (median) ${durasi(r.baca.median)}${vs}.`);
    const cepat = r.baca.bucket.filter((b) => b.label === "< 10 dtk").reduce((t, b) => t + b.n, 0);
    if (cepat / n >= 0.4) out.push(`${persen(cepat, n)} pembaca keluar sebelum 10 detik. Perkuat judul, foto pertama, dan paragraf pembuka.`);
  }
  const s75 = r.scroll.find((s) => s.label === "≥ 75%")?.n ?? 0;
  out.push(`${persen(s75, n)} pembaca sampai 75% artikel; ${persen(r.baca.tuntas, n)} membaca sampai tuntas.`);

  if (r.bukaKatalog) {
    out.push(`${persen(r.bukaKatalog, n)} pembaca lanjut membuka katalog; ${persen(r.bukaTopik, n)} membuka produk yang sesuai topik artikel.`);
    if (r.bukaKatalog > r.bukaTopik * 2 && r.bukaKatalog >= 5) out.push("Banyak pembaca membuka produk di luar topik. Pertimbangkan menambah carousel produk yang lebih cocok di artikel ini.");
  } else if (n >= MIN_DATA) {
    out.push("Belum ada pembaca yang lanjut ke katalog. Tambahkan link atau carousel produk di tengah artikel, tidak hanya di akhir.");
  }
  return out;
}

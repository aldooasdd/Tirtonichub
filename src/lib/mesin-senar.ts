// Sinkron counter mesin senar ↔ transaksi stringing (murni, tanpa DB).
// Tarikan per raket = main + cross + jumlah knot (dihitung di tirtonic.com, lib/string-finder/tarikan).
// Counter akhir hari D = counter saat buka kasir hari D+1. Semua mesin di satu cabang dijumlah.

export const JENIS_ASET = { MESIN_SENAR: "Mesin senar", PRINTER: "Printer", KOMPUTER: "Komputer / tablet", LAINNYA: "Lainnya" } as const;
export const STATUS_ASET = { AKTIF: "Aktif", SERVIS: "Servis", RUSAK: "Rusak", NONAKTIF: "Nonaktif" } as const;

/** Logika hitung per mesin (ikut pindah bersama mesinnya). */
export type ProfilMesin = {
  digit: number; // jumlah digit counter → counter berputar ke 0 setelah 10^digit − 1
  petunjuk: string; // letak angka counter di layar, untuk AI pembaca foto
};
export const PROFIL_BAWAAN: Record<string, ProfilMesin> = {
  "Precision 5.2": { digit: 6, petunjuk: "Counter = angka 6 digit kecil di baris ATAS layar (mis. 054718). Abaikan angka besar di bawahnya (tension, mis. 39.5)." },
  "Precision 9.0": { digit: 8, petunjuk: "Counter = angka hijau di kotak berlabel 'Counter' (mis. 9302). Digit nol di depan tidak menyala." },
};

export const PERLU_CEK = 0.3; // tarikan ulang > 30% → perlu dicek (brief owner 12 Des 2026)

/** Tarikan antara dua bacaan; counter akhir < awal = counter berputar. */
export function selisihCounter(awal: number, akhir: number, digit: number) {
  return akhir >= awal ? akhir - awal : 10 ** digit - awal + akhir;
}

export type Rekap = {
  tarikanMesin: number; raket: number; tarikanStandar: number; tanpaData: number;
  selisih: number; persen: number | null; estimasiRaket: number | null; status: "OK" | "PERLU_CEK" | "BELUM";
};

/** tarikanMesin = Σ selisih counter semua mesin cabang; raket/tarikanStandar dari transaksi stringing tirtonic.com. */
export function rekap(tarikanMesin: number | null, t: { raket: number; tarikanStandar: number; tanpaData: number }): Rekap {
  const base = { raket: t.raket, tarikanStandar: t.tarikanStandar, tanpaData: t.tanpaData };
  if (tarikanMesin == null) return { ...base, tarikanMesin: 0, selisih: 0, persen: null, estimasiRaket: null, status: "BELUM" };
  const selisih = tarikanMesin - t.tarikanStandar;
  const persen = tarikanMesin > 0 ? selisih / tarikanMesin : null;
  const lengkap = t.raket - t.tanpaData;
  const rata = lengkap > 0 ? t.tarikanStandar / lengkap : null;
  const estimasiRaket = rata ? Math.round((tarikanMesin / rata) * 10) / 10 : null;
  // Minus = raket tercatat lebih banyak dari tarikan mesin; mesin jalan tanpa transaksi = semua tarikan "selisih".
  const cek = selisih < 0 || (persen != null && persen > PERLU_CEK) || (tarikanMesin > 0 && t.raket === 0);
  return { ...base, tarikanMesin, selisih, persen, estimasiRaket, status: cek ? "PERLU_CEK" : "OK" };
}

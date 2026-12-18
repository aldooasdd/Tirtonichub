// Metode bayar di nota → rekening tujuan (tabel metode pembayaran Finance).
// ponytail: tabel di kode; pindah ke DB kalau Finance perlu ubah sendiri tanpa deploy.
export const AKUN_METODE: Record<string, string> = {
  "Debit BCA": "BCA - Tirtonic Global",
  "QRIS BCA": "BCA - Tirtonic Global",
  "Debit Selain BCA": "BCA - Tirtonic Global",
  "CC BCA": "BCA - Tirtonic Global",
  "Debit BRI": "BRI - Tirtonic Global",
  "QRIS BRI": "BRI - Tirtonic Global",
  "Debit Selain BRI": "BRI - Tirtonic Global",
  "CC BRI": "BRI - Tirtonic Global",
  "Debit Mandiri": "Bank Mandiri - Bisnis",
  "QRIS Mandiri": "Bank Mandiri - Bisnis",
  "Debit Selain Mandiri": "Bank Mandiri - Bisnis",
  "CC Mandiri": "Bank Mandiri - Bisnis",
  "Kredit BCA": "BCA - Tirtonic Global", // kartu kredit lewat EDC bank (kasir)
  "Kredit BRI": "BRI - Tirtonic Global",
  "Kredit Mandiri": "Bank Mandiri - Bisnis",
  SHOPEE: "BCA - Tirtonic Global",
  TOKOPEDIA: "BCA - Tirtonic Global",
  WEBSITE: "BCA - Tirtonic Global",
  QRIS: "BCA - Tirtonic Global", // QRIS dinamis Midtrans di kasir, cair ke BCA Tirtonic Global (dipotong MDR)
  "Transfer BCA": "BCA - an Yupie Milenia",
  "Transfer BRI": "BRI - an Yupie Milenia",
  "Transfer Mandiri": "Mandiri - an Yupie Milenia",
};

/** Rekening tujuan setor tunai Kepala Cabang (cash laci → bank). */
export const SETOR_AKUN = "BCA OP - Ridho";

export const TUNAI = "Tunai (kas cabang)";
export const TAK_TERPETAKAN = "Belum terpetakan";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const BY_NORM = new Map(Object.entries(AKUN_METODE).map(([m, a]) => [norm(m), a]));

/** Rekening tujuan untuk satu metode bayar di nota (huruf besar/kecil & spasi diabaikan). */
export function akunOf(method: string): string {
  const n = norm(method || "");
  if (/tunai|cash/.test(n)) return TUNAI;
  return BY_NORM.get(n) ?? TAK_TERPETAKAN;
}

/** Pilihan rekening tujuan "Transfer" di kasir. */
export const TRANSFER_KASIR = Object.keys(AKUN_METODE).filter((m) => m.startsWith("Transfer "));

/** EDC bank di kasir: hanya Debit & Kartu Kredit (QRIS hanya Midtrans). Metode tersimpan "Debit BCA", "Kredit BRI", dst. */
export const BANK_EDC = ["BCA", "BRI", "Mandiri"];
export const DEBIT_KASIR = BANK_EDC.map((b) => `Debit ${b}`);
export const KREDIT_KASIR = BANK_EDC.map((b) => `Kredit ${b}`);
/** Metode yang bisa punya MDR (AkSetting "mdr:<metode>", persen). */
export const METODE_MDR = ["QRIS", ...DEBIT_KASIR, ...KREDIT_KASIR];
/** MDR bawaan (persen) = tarif kartu bank lain (off-us) dari dokumen bank Des 2026; angka final dari mutasi rekening. Finance ubah di Jurnal Otomatis. */
export const MDR_BAWAAN: Record<string, number> = { QRIS: 0.7, "Debit BCA": 1, "Debit BRI": 1, "Debit Mandiri": 1, "Kredit BCA": 2, "Kredit BRI": 1.8, "Kredit Mandiri": 1.8 };

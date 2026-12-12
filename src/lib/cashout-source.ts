// Sumber uang pembelian. Hanya KASIR yang mengurangi saldo cash laci kasir cabang.
// Baru: "AKUN:<kode akun>" = rekening persis (pilihan dari akun Kas & Bank). MANDIRI/BCA/BRI = data lama.
export const CASHOUT_SOURCES = [
  { key: "KASIR", label: "Kasir (cash laci)" },
  { key: "MANDIRI", label: "Bank Mandiri" },
  { key: "BCA", label: "Bank BCA" },
  { key: "BRI", label: "Bank BRI" },
] as const;
export type Rekening = { kode: string; nama: string };
export const isCashoutSource = (s: string) => CASHOUT_SOURCES.some((x) => x.key === s) || /^AKUN:[\w.-]{1,30}$/.test(s);
export const sourceLabel = (s: string | null | undefined, rek: Rekening[] = []) =>
  s?.startsWith("AKUN:") ? rek.find((r) => r.kode === s.slice(5))?.nama ?? s.slice(5) : CASHOUT_SOURCES.find((x) => x.key === s)?.label ?? "Kasir (cash laci)";
/** Pilihan "Bayar dari" di form: kasir + rekening persis. */
export const pilihanSumber = (rek: Rekening[]) => [{ key: "KASIR", label: "Kasir (cash laci)" }, ...rek.map((r) => ({ key: `AKUN:${r.kode}`, label: r.nama }))];

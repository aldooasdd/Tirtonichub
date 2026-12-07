/** Balasan WA Direksi untuk cek transfer: HANYA "masuk" atau "masuk AB12CD34" → setujui. Kode = kode pesanan 8 karakter (opsional). */
export function parseBalasTransfer(text: string): { kode: string | null } | null {
  const m = text.trim().toLowerCase().match(/^masuk(?:\s+([a-z0-9]{8}))?[.!]?$/);
  return m ? { kode: m[1]?.toUpperCase() ?? null } : null;
}

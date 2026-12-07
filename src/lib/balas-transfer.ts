/** Balasan WA Direksi untuk cek transfer: "masuk" / "masuk AB12CD34" / "sudah masuk" / "ok" → setujui. Kode = kode pesanan 8 karakter (opsional). */
export function parseBalasTransfer(text: string): { kode: string | null } | null {
  const t = text.trim().toLowerCase();
  const m = t.match(/^(?:sudah |udah |sdh |dah )?(masuk|ok|oke|okay|setuju|acc|ya)\b[\s:.,!-]*([a-z0-9]{8})?\b/);
  return m ? { kode: m[2]?.toUpperCase() ?? null } : null;
}

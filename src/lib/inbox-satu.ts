// Logika murni Inbox gabungan (dipakai server & klien).

/** Umur singkat: "5 mnt", "3 jam", "2 hr". */
export const umur = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60000));
  return m < 60 ? `${m} mnt` : m < 1440 ? `${Math.floor(m / 60)} jam` : `${Math.floor(m / 1440)} hr`;
};

/** Penanda waktu balas: pesan terakhir dari pelanggan > 10 menit = merah. */
export function sla(perluBalas: boolean, ms: number): { tone: "bad" | "warn" | "ok"; label: string } {
  if (!perluBalas) return { tone: "ok", label: "Dibalas" };
  return ms > 10 * 60000 ? { tone: "bad", label: `Belum dibalas ${umur(ms)}` } : { tone: "warn", label: umur(ms) };
}

/** Nomor HP sama (9 digit terakhir). Nomor tersamar marketplace ("62812****10") tidak dicocokkan. */
export function hpSama(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b || a.includes("*") || b.includes("*")) return false;
  const x = a.replace(/\D/g, "");
  const y = b.replace(/\D/g, "");
  return x.length >= 8 && y.length >= 8 && x.slice(-9) === y.slice(-9);
}

/** Sisa jendela balas 24 jam Meta sejak pesan terakhir pelanggan. */
export const sisa24 = (lastInMs: number | null, now: number) => {
  if (!lastInMs) return null;
  const s = lastInMs + 24 * 3600_000 - now;
  return s > 0 ? umur(s) : null;
};

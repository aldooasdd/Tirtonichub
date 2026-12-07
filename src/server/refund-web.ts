import "server-only";

// Refund pesanan tirtonic.com. Data di DB website; dibaca/diubah lewat /api/hub/refund (POINTS_API_SECRET).
const base = () => (process.env.TIRTONIC_WEB_URL || "https://www.tirtonic.com").replace(/\/$/, "");

export async function webRefund<T>(init: { query?: Record<string, string>; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`${base()}/api/hub/refund${init.query ? `?${new URLSearchParams(init.query)}` : ""}`, {
    method: init.body ? "POST" : "GET",
    // FormData (unggah bukti transfer) → fetch set multipart sendiri.
    headers: { "x-hub-secret": process.env.POINTS_API_SECRET ?? "", ...(init.body && !(init.body instanceof FormData) ? { "content-type": "application/json" } : {}) },
    body: init.body instanceof FormData ? init.body : init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(45_000),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `Tirtonic.com: ${res.status}`);
  return j;
}

export type WebOrder = { invoice: string; nama: string; telepon: string; total: number; status: string; metodeBayar: string | null; paidAt: string | null; createdAt: string };
export type WebRefund = {
  id: string; status: string; bukaSampai: string; dibukaOleh: string | null; otomatis: boolean; metode: string | null; jumlah: number;
  alasan: string | null; tujuanJenis: string | null; tujuanNama: string | null; tujuanNomor: string | null; tujuanPemilik: string | null;
  diajukanAt: string | null; diputusOleh: string | null; diputusAt: string | null; catatan: string | null; selesaiAt: string | null; buktiUrl: string | null; updatedAt: string;
  order: WebOrder;
};

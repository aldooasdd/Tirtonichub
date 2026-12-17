// Blibli Seller API (seller-api.blibli.com, docs butuh login). Tanpa OAuth: Basic(clientId:clientKey) + Api-Seller-Key.
// ponytail: header Signature belum dibuat — hanya wajib bila seller mengaktifkan "Kata Sandi Khusus" di Seller Center.
import { randomUUID } from "node:crypto";

const BASE = "https://api.blibli.com/v2/proxy";
const env = (k: string) => process.env[k] ?? "";
export const blibliReady = () => ["BLIBLI_CLIENT_ID", "BLIBLI_CLIENT_KEY", "BLIBLI_SELLER_KEY", "BLIBLI_STORE_CODE", "BLIBLI_USERNAME"].every((k) => env(k));

export async function blibliFetch<T>(method: string, path: string, body?: unknown, query: Record<string, string> = {}): Promise<T> {
  const q = new URLSearchParams({
    requestId: `tirtonic-${randomUUID()}`, storeCode: env("BLIBLI_STORE_CODE"), username: env("BLIBLI_USERNAME"), storeId: "10001", channelId: "Tirtonic", ...query,
  });
  const res = await fetch(`${BASE}${path}?${q}`, {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${env("BLIBLI_CLIENT_ID")}:${env("BLIBLI_CLIENT_KEY")}`).toString("base64")}`,
      "Api-Seller-Key": env("BLIBLI_SELLER_KEY"),
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let j: { success?: boolean; errorMessage?: string; errorCode?: string } & Record<string, unknown> = {};
  try { j = JSON.parse(text); } catch { /* bukan JSON */ }
  if (!res.ok || j.success === false) throw new Error(`Blibli ${res.status}: ${j.errorMessage || j.errorCode || text.slice(0, 200)}`);
  return j as T;
}

/** Cek koneksi (read-only): jumlah produk aktif. */
export async function blibliCek() {
  const r = await blibliFetch<{ paging?: { totalRecord?: number } }>("POST", "/seller/v1/products/filter", { filter: {}, paging: { page: 0, size: 1 } });
  return r.paging?.totalRecord ?? 0;
}

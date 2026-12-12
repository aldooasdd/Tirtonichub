// QRIS dinamis Midtrans untuk kasir /pos.
// Env: MIDTRANS_SERVER_KEY (wajib), MIDTRANS_PRODUCTION=1 untuk akun live (kosong = sandbox).
// MIDTRANS_MODE=core → Core API (gambar QR langsung). Bawaan snap: akun belum diaktifkan Core API (402 "Payment channel is not activated"),
// jadi dibuat transaksi Snap khusus QRIS dan halamannya disematkan (iframe) di kasir & layar pembeli.
// ponytail: QR mentah lewat Snap butuh X-Snap-Signature (khusus Snap JS), jadi tampil via halaman Snap; balik ke core begitu Midtrans aktifkan.
// ponytail: status lunas dicek dengan polling dari kasir (GET status), tanpa webhook — server di balik CGNAT tetap jalan.

const base = () => (process.env.MIDTRANS_PRODUCTION === "1" ? "https://api.midtrans.com" : "https://api.sandbox.midtrans.com");
const auth = () => ({ authorization: `Basic ${Buffer.from(`${process.env.MIDTRANS_SERVER_KEY ?? ""}:`).toString("base64")}`, accept: "application/json", "content-type": "application/json" });

export const midtransSiap = () => !!process.env.MIDTRANS_SERVER_KEY;

/** Buat tagihan QRIS. Hasil: URL gambar QR (core) atau URL halaman Snap QRIS (snap). */
export async function qrisCharge(orderId: string, amount: number): Promise<{ qrUrl: string } | { error: string }> {
  if (process.env.MIDTRANS_MODE !== "core") {
    const snap = process.env.MIDTRANS_PRODUCTION === "1" ? "https://app.midtrans.com" : "https://app.sandbox.midtrans.com";
    const r = await fetch(`${snap}/snap/v1/transactions`, {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({ transaction_details: { order_id: orderId, gross_amount: amount }, enabled_payments: ["other_qris"], expiry: { unit: "minutes", duration: 15 } }),
      signal: AbortSignal.timeout(15000),
    }).catch(() => null);
    const s = (await r?.json().catch(() => null)) as { redirect_url?: string; error_messages?: string[] } | null;
    return s?.redirect_url ? { qrUrl: s.redirect_url } : { error: s?.error_messages?.join(", ") ?? "Midtrans tidak menjawab." };
  }
  const res = await fetch(`${base()}/v2/charge`, {
    method: "POST",
    headers: auth(),
    body: JSON.stringify({ payment_type: "qris", transaction_details: { order_id: orderId, gross_amount: amount }, qris: { acquirer: "gopay" }, custom_expiry: { expiry_duration: 15, unit: "minute" } }),
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  const j = (await res?.json().catch(() => null)) as { status_code?: string; status_message?: string; actions?: { name: string; url: string }[] } | null;
  const qr = j?.actions?.find((a) => a.name === "generate-qr-code")?.url;
  if (!qr) return { error: j?.status_message ?? "Midtrans tidak menjawab." };
  return { qrUrl: qr };
}

/** Status tagihan: PAID | PENDING | EXPIRED. Snap yang belum dipindai = 404 (belum ada transaksi) → PENDING. */
export async function qrisStatus(orderId: string): Promise<"PAID" | "PENDING" | "EXPIRED"> {
  const res = await fetch(`${base()}/v2/${encodeURIComponent(orderId)}/status`, { headers: auth(), signal: AbortSignal.timeout(10000) }).catch(() => null);
  const j = (await res?.json().catch(() => null)) as { transaction_status?: string; status_code?: string } | null;
  const s = j?.transaction_status;
  if (s === "settlement" || s === "capture") return "PAID";
  if (s === "expire" || s === "cancel" || s === "deny" || s === "failure") return "EXPIRED";
  return "PENDING";
}

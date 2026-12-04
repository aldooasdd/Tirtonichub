/** Tebak marketplace asal penjualan online input Admin dari no. pesanan / teks pembayaran.
 *  ponytail: heuristik format nomor; tambah field platform di form input kalau tebakan sering meleset. */
export function asalOnline(notaNo: string | null, teks = ""): "SHOPEE" | "TOKOPEDIA" | "WEBSITE" | null {
  const n = (notaNo ?? "").trim().toUpperCase();
  const t = `${n} ${teks}`.toLowerCase();
  if (n.startsWith("TIRT-") || /website|tirtonic\.com/.test(t)) return "WEBSITE";
  if (/^\d{6}[A-Z0-9]{8}$/.test(n) || t.includes("shopee")) return "SHOPEE";
  if (/^\d{15,20}$/.test(n) || n.startsWith("INV/") || /tokopedia|tokped|tiktok/.test(t)) return "TOKOPEDIA";
  return null;
}

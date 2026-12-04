// Kirim purchase tirtonic.com ke GA4 (sekali per order, tandai MarketplaceOrder.ga4At).
// Google Ads ambil dari GA4: Sasaran → Konversi → Impor → GA4 "purchase".
import { prisma } from "@/server/db";
import { MP_MAKS_UMUR, payloadGa4, type Purchase } from "@/lib/ga4";

export const ga4Siap = () => !!process.env.GA4_API_SECRET;

export async function kirimPurchase(list: Purchase[]): Promise<void> {
  const secret = process.env.GA4_API_SECRET;
  if (!secret) return;
  const mid = process.env.GA4_MEASUREMENT_ID || "G-8SEHXV32QQX";
  const baru = list.filter((p) => Date.now() - Date.parse(p.paidAt) < MP_MAKS_UMUR);
  if (!baru.length) return;
  const sudah = new Set(
    (await prisma.marketplaceOrder.findMany({ where: { platform: "WEBSITE", orderSn: { in: baru.map((p) => p.sn) }, ga4At: { not: null } }, select: { orderSn: true } })).map((o) => o.orderSn),
  );
  for (const p of baru) {
    if (sudah.has(p.sn)) continue;
    const res = await fetch(`https://www.google-analytics.com/mp/collect?measurement_id=${mid}&api_secret=${encodeURIComponent(secret)}`, {
      method: "POST",
      body: JSON.stringify(payloadGa4(p)),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      console.error(`[ga4] ${p.sn}: HTTP ${res.status}`);
      continue;
    }
    await prisma.marketplaceOrder.updateMany({ where: { platform: "WEBSITE", orderSn: p.sn }, data: { ga4At: new Date() } });
  }
}

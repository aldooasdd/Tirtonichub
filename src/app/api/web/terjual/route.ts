import { NextRequest } from "next/server";
import { prisma } from "@/server/db";
import { DEMO } from "@/server/marketplace/sync";

export const dynamic = "force-dynamic";

// tirtonic.com: jumlah terjual per nama barang dari Shopee + Tokopedia + nota toko offline (final),
// untuk label "X terjual" di kartu produk. Web mencocokkan nama ke produknya sendiri dan menambah
// penjualan web dari DB-nya (pesanan WEBSITE di sini tidak dihitung supaya tidak dobel).
// Nota channel "online" = input ulang pesanan marketplace → tidak dihitung (sudah ada di MarketplaceOrder).
// Kunci x-points-secret.
export async function GET(req: NextRequest) {
  const secret = process.env.POINTS_API_SECRET;
  if (!secret || req.headers.get("x-points-secret") !== secret) return new Response("Unauthorized", { status: 401 });
  const [mp, nota] = await Promise.all([
    prisma.marketplaceOrder.findMany({
      where: { platform: { in: ["SHOPEE", "TOKOPEDIA"] }, status: { notIn: ["CANCELLED", "UNPAID", "TO_RETURN"] }, shopId: { not: DEMO } },
      select: { items: true },
    }),
    prisma.salesReport.findMany({ where: { channel: "offline", approvedAt: { not: null } }, select: { items: true } }),
  ]);
  const jumlah = new Map<string, number>();
  for (const r of [...mp, ...nota]) {
    for (const i of (Array.isArray(r.items) ? r.items : []) as { name?: string; qty?: number }[]) {
      const n = i?.name?.trim();
      const q = Math.round(Number(i?.qty) || 0);
      if (n && q > 0) jumlah.set(n, (jumlah.get(n) ?? 0) + q);
    }
  }
  return Response.json({ baris: [...jumlah].map(([n, q]) => ({ n, q })) });
}

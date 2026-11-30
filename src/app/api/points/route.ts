import { NextRequest } from "next/server";
import { prisma } from "@/server/db";
import { SINCE, acePoints, emptyPayload, normPhone } from "@/server/ace-points";

// Ace Points pelanggan dari nota penjualan (SalesReport) yang SUDAH final (approvedAt != null).
// 1 Ace = Rp1.000 (nilai tukar). Poin DIPEROLEH per nota: floor(grandTotal / rupiah-per-Ace tier).
// Tier ditentukan dari belanja 12 bulan berjalan SAAT nota dibuat (rolling, nota-nota sebelumnya).
// Loyalty dimulai 1 Nov 2026 WIB — nota sebelum itu tidak dihitung.
// Flag keanggotaan (coach=1 / prive=1) dikirim app toko (tabel Member ada di app toko):
//   coach → rate Green Rp50rb/Ace; prive → rate Privé Rp40rb/Ace. Dipakai kalau lebih bagus
//   dari tier belanja. Referral 2% murid dihitung di app toko, bukan di sini.
// Dipanggil app toko (lintas-repo) pakai header rahasia x-points-secret.

export async function GET(req: NextRequest) {
  const secret = process.env.POINTS_API_SECRET;
  if (!secret || req.headers.get("x-points-secret") !== secret) {
    return new Response("Unauthorized", { status: 401 });
  }
  // Mode all: semua nota final per nomor (dashboard Member tirtonic.com: daftar, tier, belanja, cabang).
  // ponytail: kirim semua nota sejak SINCE sekaligus; paginate kalau sudah puluhan ribu nota.
  if (req.nextUrl.searchParams.get("all") === "1") {
    const all = await prisma.salesReport.findMany({
      where: { approvedAt: { not: null }, soldAt: { gte: SINCE } },
      select: { soldAt: true, grandTotal: true, phone: true, customer: true, branchName: true },
      orderBy: { soldAt: "asc" },
    });
    const members: Record<string, { name: string | null; rows: { soldAt: Date; grandTotal: number; branchName: string | null }[] }> = {};
    for (const r of all) {
      // nomor bisa ada di kolom phone atau (nota lama) di kolom customer
      const p = normPhone(r.phone) ?? normPhone(r.customer);
      if (!p) continue;
      const m = (members[p] ??= { name: null, rows: [] });
      if (r.customer && !normPhone(r.customer)) m.name = r.customer.trim();
      m.rows.push({ soldAt: r.soldAt, grandTotal: r.grandTotal, branchName: r.branchName });
    }
    return Response.json({ since: SINCE.toISOString(), members });
  }

  const phone = normPhone(req.nextUrl.searchParams.get("phone"));
  if (!phone) return Response.json(emptyPayload());

  const r = await acePoints(phone, { coach: req.nextUrl.searchParams.get("coach") === "1", prive: req.nextUrl.searchParams.get("prive") === "1", raw: req.nextUrl.searchParams.get("raw") === "1" });
  return Response.json(r);
}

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
  // Dashboard pembeli tirtonic.com (tab Pesanan Toko): mode=nota → nota toko offline final milik nomor ini;
  // mode=pdf&nota=JOG-0001 → PDF nota (hanya kalau nomornya cocok). Proxy di server tirtonic.com, secret tak ke browser.
  const mode = req.nextUrl.searchParams.get("mode");
  if (mode === "nota" || mode === "pdf") {
    if (!phone) return mode === "nota" ? Response.json({ nota: [] }) : new Response("Not found", { status: 404 });
    const lokal = "0" + phone.slice(2);
    const milik = { OR: [{ phone: { in: [phone, lokal] } }, { customer: { in: [phone, lokal] } }] };
    const where = { channel: "offline", approvedAt: { not: null }, ...milik };
    const cabang = (b: string | null) => (b ?? "").replace(/^Tirtonic\s+(Cabang\s+)?/i, "").trim() || "-";
    const bersih = (n: string) => n.replace(/\s*\([^()]+\)$/, "");
    type It = { name: string; qty: number; price: number; total?: number };
    if (mode === "nota") {
      const rows = await prisma.salesReport.findMany({
        where,
        orderBy: { soldAt: "desc" },
        take: 50,
        select: { notaNo: true, soldAt: true, branchName: true, items: true, grandTotal: true, payments: true, discountNote: true },
      });
      return Response.json({
        nota: rows.map((r) => ({
          notaNo: r.notaNo,
          soldAt: r.soldAt.toISOString(),
          cabang: cabang(r.branchName),
          items: ((r.items as It[] | null) ?? []).map((i) => ({ name: bersih(i.name), qty: i.qty, price: i.price, total: i.total ?? Math.round(i.qty * i.price) })),
          total: r.grandTotal,
          payments: (r.payments as { method: string; amount: number }[] | null) ?? [],
          discountNote: r.discountNote,
        })),
      });
    }
    const notaNo = (req.nextUrl.searchParams.get("nota") ?? "").trim().toUpperCase();
    const r = notaNo ? await prisma.salesReport.findFirst({ where: { ...where, notaNo } }) : null;
    if (!r) return new Response("Not found", { status: 404 });
    const alamat = r.branchName ? (await prisma.branch.findUnique({ where: { name: r.branchName }, select: { address: true } }))?.address : null;
    const { buatStrukPdf } = await import("@/server/struk-pdf");
    const pdf = await buatStrukPdf({
      notaNo: r.notaNo ?? notaNo, soldAt: r.soldAt, cabang: r.branchName ?? "", alamat, kasir: r.employee ?? "", phone,
      lines: ((r.items as It[] | null) ?? []).map((i) => ({ name: bersih(i.name), qty: i.qty, price: i.price })),
      sub: r.subtotal, potong: Math.max(0, r.subtotal - r.grandTotal), total: r.grandTotal,
      pays: (r.payments as { method: string; amount: number }[] | null) ?? [], change: 0, points: 0,
    });
    return new Response(pdf.slice().buffer as ArrayBuffer, { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="Nota-${r.notaNo}.pdf"` } });
  }
  if (!phone) return Response.json(emptyPayload());

  const r = await acePoints(phone, { coach: req.nextUrl.searchParams.get("coach") === "1", prive: req.nextUrl.searchParams.get("prive") === "1", raw: req.nextUrl.searchParams.get("raw") === "1" });
  return Response.json(r);
}

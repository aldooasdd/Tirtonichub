import { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { prisma } from "@/server/db";
import { requireMedia } from "@/server/auth/rbac";
import { mediaAccess } from "@/server/media/auth";
import { perbaruiClosing } from "@/server/actions/inquiry";
import { produkInbox } from "@/server/inquiry-produk";
import { periodeInquiry } from "@/lib/inquiry";

const KANAL: Record<string, string> = { WA: "WhatsApp", IG: "Instagram DM", IGK: "Komentar IG", FB: "Facebook", SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia" };

/** Export Excel Inquiry: sheet Produk (dibahas & closing) + sheet Kirim produk (riwayat). */
export async function GET(req: NextRequest) {
  if (!(await mediaAccess(await requireMedia())).full) return new Response("Hanya admin penuh", { status: 403 });
  const sp = req.nextUrl.searchParams;
  const { dari, sampai, nama } = periodeInquiry({ bulan: sp.get("bulan"), hari: sp.get("hari") });
  await perbaruiClosing();
  const [produk, kirim] = await Promise.all([
    produkInbox(dari, sampai),
    prisma.inboxKirim.findMany({ where: { at: { gte: dari, lt: sampai } }, orderBy: { at: "asc" } }),
  ]);
  const users = new Map((await prisma.user.findMany({ where: { id: { in: [...new Set(kirim.map((k) => k.userId))] } }, select: { id: true, fullName: true } })).map((u) => [u.id, u.fullName]));

  const wb = new ExcelJS.Workbook();
  const p = wb.addWorksheet("Produk");
  p.columns = [
    { header: "Produk", key: "label", width: 60 },
    { header: "Chat membahas", key: "chat", width: 15 },
    { header: "Closing (beli produk sama ≤7 hari)", key: "closing", width: 32 },
    { header: "% closing", key: "persen", width: 11 },
    { header: "Omzet", key: "omzet", width: 16 },
  ];
  for (const r of produk) p.addRow({ ...r, persen: r.chat ? r.closing / r.chat : 0 });
  p.getColumn("persen").numFmt = "0%";
  p.getColumn("omzet").numFmt = "#,##0";

  const k = wb.addWorksheet("Kirim produk");
  k.columns = [
    { header: "Waktu (WIB)", key: "at", width: 18 },
    { header: "Admin", key: "admin", width: 18 },
    { header: "Kanal", key: "kanal", width: 14 },
    { header: "Pelanggan", key: "pelanggan", width: 22 },
    { header: "Produk", key: "produk", width: 50 },
    { header: "Harga", key: "harga", width: 13 },
    { header: "Status", key: "status", width: 14 },
    { header: "Omzet", key: "omzet", width: 13 },
  ];
  for (const r of kirim)
    k.addRow({
      at: r.at.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "short", timeStyle: "short" }),
      admin: users.get(r.userId) ?? "?",
      kanal: KANAL[r.kanal] ?? r.kanal,
      pelanggan: r.nama || r.phone || "",
      produk: r.produk,
      harga: r.harga,
      status: r.closing === null ? "Menunggu" : r.closing ? "Closing" : "Tidak closing",
      omzet: r.omzet ?? null,
    });
  for (const c of ["harga", "omzet"]) k.getColumn(c).numFmt = "#,##0";
  for (const ws of [p, k]) ws.getRow(1).font = { bold: true };

  return new Response(await wb.xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="inquiry-${nama}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}

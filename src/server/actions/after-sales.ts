"use server";

// After sales pesanan website & lainnya. Alur: OS buat link → customer isi form → (RETUR/CANCEL) sales POS terima barang
// → Stock Room cek → OS selesaikan. CASHBACK: form → OS selesaikan. Tiap langkah WA otomatis (server/after-sales).
import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireAuth, requireOnlineSales, assert } from "@/server/auth/rbac";
import { can } from "@/server/auth/permissions";
import { newTok, TOK_RE } from "@/server/studio/share-link";
import { normPhone } from "@/lib/pos-rules";
import { logActivity } from "@/server/activity-log";
import { rateLimit } from "@/server/rate-limit";
import { JENIS, kabarDiajukan, kabarDicek, kabarSelesai, pesanLink } from "@/server/after-sales";

const PATH = "/penjualan-online/after-sales";
const DIURUS_APLIKASI = ["SHOPEE", "TOKOPEDIA"];

/** Cari pesanan: marketplace (website, Blibli, …) dulu, lalu nota POS. */
export async function asCariNota(no: string) {
  await requireOnlineSales();
  const sn = no.trim();
  if (!sn) return { ok: false as const, message: "Isi no nota." };
  const o = await prisma.marketplaceOrder.findFirst({ where: { orderSn: { equals: sn, mode: "insensitive" } }, select: { platform: true, orderSn: true, buyer: true, recipient: true, phone: true, total: true, branchId: true, items: true } });
  if (o) {
    if (DIURUS_APLIKASI.includes(o.platform)) return { ok: false as const, message: `Pesanan ${o.platform === "SHOPEE" ? "Shopee" : "Tokopedia"} — retur/cancel diurus di aplikasinya.` };
    const items = ((o.items as { name?: string; qty?: number }[] | null) ?? []).map((i) => `${i.name ?? "-"} ×${i.qty ?? 1}`);
    return { ok: true as const, notaNo: o.orderSn, platform: o.platform, nama: o.recipient ?? o.buyer ?? "", phone: normPhone(o.phone ?? "") ?? "", total: o.total, branchId: o.branchId, items };
  }
  const r = await prisma.salesReport.findFirst({ where: { notaNo: { equals: sn, mode: "insensitive" } }, orderBy: { soldAt: "desc" }, select: { notaNo: true, customer: true, phone: true, grandTotal: true, branchId: true, items: true, channel: true } });
  if (!r?.notaNo) return { ok: false as const, message: "Nota tidak ditemukan." };
  const items = ((r.items as { name?: string; qty?: number }[] | null) ?? []).map((i) => `${i.name ?? "-"} ×${i.qty ?? 1}`);
  return { ok: true as const, notaNo: r.notaNo, platform: r.channel === "online" ? "ONLINE" : "POS", nama: r.customer ?? "", phone: r.phone ?? "", total: r.grandTotal, branchId: r.branchId, items };
}

/** OS buat link form + pesan siap salin. */
export async function asBuat(input: { notaNo: string; jenis: string; nama: string; phone: string }) {
  const ctx = await requireOnlineSales();
  if (!(input.jenis in JENIS)) return { ok: false as const, message: "Pilih retur, cancel, atau cashback." };
  const n = await asCariNota(input.notaNo);
  if (!n.ok) return n;
  const phone = normPhone(input.phone);
  if (!phone) return { ok: false as const, message: "Nomor WA customer tidak valid." };
  const aktif = await prisma.afterSales.findFirst({ where: { notaNo: n.notaNo, jenis: input.jenis, status: { notIn: ["SELESAI", "BATAL", "DITOLAK"] } } });
  if (aktif) return { ok: true as const, tok: aktif.tok, pesan: pesanLink(aktif), message: "Pengajuan ini sudah ada — link lama dipakai." };
  const r = await prisma.afterSales.create({
    data: { tok: newTok(), jenis: input.jenis, notaNo: n.notaNo, platform: n.platform, branchId: n.branchId, nama: input.nama.trim().slice(0, 80) || null, phone, total: n.total, dibuatBy: ctx.userId },
  });
  await logActivity(ctx, { action: "AFTER_SALES_BUAT", entity: "AfterSales", entityId: r.id, after: { notaNo: r.notaNo, jenis: r.jenis } }).catch(() => null);
  revalidatePath(PATH);
  return { ok: true as const, tok: r.tok, pesan: pesanLink(r), message: "Link dibuat. Salin pesannya ke WA customer." };
}

/** Stock Room cek barang yang sudah diterima POS. */
export async function asCek(id: string, ok: boolean, catatan: string) {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.manageStock));
  const r = await prisma.afterSales.findUnique({ where: { id } });
  if (!r || r.status !== "DITERIMA") return { ok: false, message: "Belum diterima POS / sudah dicek." };
  if (!ok && !catatan.trim()) return { ok: false, message: "Tulis alasan ditolak." };
  const u = await prisma.afterSales.update({ where: { id }, data: { status: ok ? "OK" : "DITOLAK", catatan: catatan.trim().slice(0, 300) || null, dicekAt: new Date(), dicekBy: ctx.userId } });
  await kabarDicek(u, ok);
  await logActivity(ctx, { action: "AFTER_SALES_CEK", entity: "AfterSales", entityId: id, after: { ok, catatan } }).catch(() => null);
  revalidatePath(PATH);
  return { ok: true, message: ok ? "Lolos cek. OS shift hari ini sudah dikabari." : "Ditolak. OS & customer dikabari." };
}

/** OS tandai selesai (retur: setelah tukar barang; cancel/cashback: dana sudah dikembalikan). */
export async function asSelesai(id: string, nilai: number, catatan: string) {
  const ctx = await requireOnlineSales();
  const r = await prisma.afterSales.findUnique({ where: { id } });
  if (!r) return { ok: false, message: "Tidak ditemukan." };
  const siap = r.status === "OK" || (r.jenis === "CASHBACK" && r.status === "DIAJUKAN");
  if (!siap) return { ok: false, message: r.jenis === "CASHBACK" ? "Customer belum mengisi form." : "Barang belum lolos cek Stock Room." };
  if (r.jenis !== "RETUR" && !(nilai > 0)) return { ok: false, message: "Isi nominal dana yang dikembalikan." };
  const u = await prisma.afterSales.update({
    where: { id },
    data: { status: "SELESAI", nilai: r.jenis === "RETUR" ? null : Math.round(nilai), catatan: [r.catatan, catatan.trim()].filter(Boolean).join(" · ").slice(0, 400) || null, selesaiAt: new Date(), selesaiBy: ctx.userId },
  });
  await kabarSelesai(u);
  await logActivity(ctx, { action: "AFTER_SALES_SELESAI", entity: "AfterSales", entityId: id, after: { nilai } }).catch(() => null);
  revalidatePath(PATH);
  return { ok: true, message: "Selesai. Customer dikabari, catatan masuk Rekap Penjualan Finance." };
}

export async function asBatal(id: string) {
  const ctx = await requireOnlineSales();
  const r = await prisma.afterSales.findUnique({ where: { id } });
  if (!r || r.status === "SELESAI") return { ok: false, message: "Tidak bisa dibatalkan." };
  await prisma.afterSales.update({ where: { id }, data: { status: "BATAL", selesaiAt: new Date(), selesaiBy: ctx.userId } });
  revalidatePath(PATH);
  return { ok: true, message: "Dibatalkan, link form mati." };
}

/** Publik (tanpa login): customer kirim form. File sudah diunggah lewat /api/as/up (kunci nota/as/<tok>/…). */
export async function asKirim(tok: string, input: { alasan: string; rekening: string; fotoKeys: string[]; notaKey: string; videoKey: string }) {
  if (!TOK_RE.test(tok) || !rateLimit(`as:${tok}`, 10, 3600)) return { ok: false, message: "Tautan tidak valid." };
  const r = await prisma.afterSales.findUnique({ where: { tok } });
  if (!r || r.status !== "LINK") return { ok: false, message: "Form ini sudah dikirim atau tidak berlaku lagi." };
  const milik = (k: string) => typeof k === "string" && k.startsWith(`nota/as/${tok}/`) && !k.includes("..");
  const foto = (input.fotoKeys ?? []).filter(milik).slice(0, 8);
  const alasan = input.alasan?.trim().slice(0, 1000) ?? "";
  const rekening = input.rekening?.trim().slice(0, 200) ?? "";
  const perluVideo = r.jenis !== "CASHBACK";
  const perluRek = r.jenis !== "RETUR";
  if (!alasan) return { ok: false, message: "Tulis alasannya." };
  if (!foto.length) return { ok: false, message: "Unggah minimal 1 foto barang." };
  if (!milik(input.notaKey)) return { ok: false, message: "Unggah foto nota / invoice." };
  if (perluVideo && !milik(input.videoKey)) return { ok: false, message: "Unggah video unboxing." };
  if (perluRek && !rekening) return { ok: false, message: "Isi nomor rekening / e-wallet untuk pengembalian dana." };
  const u = await prisma.afterSales.update({
    where: { tok },
    data: { status: "DIAJUKAN", alasan, rekening: perluRek ? rekening : null, fotoKeys: foto, notaKey: input.notaKey, videoKey: milik(input.videoKey) ? input.videoKey : null, diajukanAt: new Date() },
  });
  await kabarDiajukan(u);
  return { ok: true, message: "Terima kasih, pengajuan terkirim. Kami kabari lewat WhatsApp." };
}


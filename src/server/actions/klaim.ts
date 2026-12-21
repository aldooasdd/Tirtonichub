"use server";

import { revalidatePath } from "next/cache";
import { requireAuth, requireFinance, requireHeadBranch } from "@/server/auth/rbac";
import { isSuperRole } from "@/lib/roles";
import { prisma } from "@/server/db";
import { logActivity } from "@/server/activity-log";
import { notifyBranchHeads, notifyRole } from "@/server/notify";
import { makeKey, putObject } from "@/server/storage";

type Res = { ok: boolean; message?: string };
const TGL = /^\d{4}-\d{2}-\d{2}$/;
const hari = (t: string) => new Date(`${t}T00:00:00Z`); // kunci hari WIB
const rp = (n: number) => "Rp" + n.toLocaleString("id-ID");

/** Kegiatan kalender (Beranda) di tanggal WIB itu. Lembur harus sesuai kegiatan. */
export async function kegiatanTanggal(tanggal: string): Promise<string[]> {
  await requireAuth();
  if (!TGL.test(tanggal)) return [];
  const awal = new Date(`${tanggal}T00:00:00+07:00`), akhir = new Date(awal.getTime() + 86_400_000);
  const ev = await prisma.calendarEvent.findMany({ where: { startTime: { lt: akhir }, endTime: { gte: awal } }, select: { title: true }, orderBy: { startTime: "asc" } });
  return ev.map((e) => e.title);
}

export async function ajukanLembur(d: { tanggal: string; jam: number; kegiatan: string; ket: string }): Promise<Res> {
  const ctx = await requireAuth();
  const jam = Math.round((Number(d.jam) || 0) * 2) / 2;
  if (!TGL.test(d.tanggal) || !(jam > 0 && jam <= 12)) return { ok: false, message: "Isi tanggal & jam lembur (0,5–12 jam)." };
  const kegiatan = await kegiatanTanggal(d.tanggal);
  if (!kegiatan.length) return { ok: false, message: "Tidak ada kegiatan di kalender tanggal itu. Lembur harus sesuai kegiatan kalender." };
  if (!kegiatan.includes(d.kegiatan)) return { ok: false, message: "Pilih kegiatan kalender." };
  const k = await prisma.klaim.create({ data: { userId: ctx.userId, jenis: "LEMBUR", tanggal: hari(d.tanggal), jam, kegiatan: d.kegiatan, ket: d.ket.trim().slice(0, 300) || "-" } });
  const u = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { fullName: true } });
  await notifyBranchHeads(ctx.branchId, { type: "klaim", title: `Lembur ${u?.fullName ?? ""} ${jam} jam perlu ACC`, body: d.kegiatan, link: "/sales/dashboard" });
  await logActivity(ctx, { action: "CREATE", entity: "Klaim", entityId: k.id, after: { jenis: "LEMBUR", jam } }).catch(() => null);
  revalidatePath("/sales/dashboard");
  return { ok: true };
}

export async function ajukanReimburse(d: { tanggal: string; jumlah: number; ket: string; foto: string; mime: string }): Promise<Res> {
  const ctx = await requireAuth();
  const jumlah = Math.round(Number(d.jumlah) || 0);
  if (!TGL.test(d.tanggal) || jumlah <= 0 || !d.ket.trim()) return { ok: false, message: "Isi tanggal, jumlah & keperluan." };
  if (!d.foto) return { ok: false, message: "Upload foto nota." };
  // Revisi 2 Finance: nota maks 30 hari dari tanggal tercetak.
  const umur = (Date.parse(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" })) - Date.parse(d.tanggal)) / 86_400_000;
  if (umur < 0 || umur > 30) return { ok: false, message: "Tanggal nota maksimal 30 hari yang lalu (dan tidak boleh di masa depan)." };
  const fotoKey = makeKey("nota/reimburse", d.mime.includes("png") ? "png" : "jpg");
  await putObject(fotoKey, Buffer.from(d.foto, "base64"), d.mime || "image/jpeg");
  const k = await prisma.klaim.create({ data: { userId: ctx.userId, jenis: "REIMBURSE", tanggal: hari(d.tanggal), jumlah, ket: d.ket.trim().slice(0, 300), fotoKey } });
  const u = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { fullName: true } });
  await notifyRole("FINANCE", { type: "klaim", title: `Reimbursement ${u?.fullName ?? ""} ${rp(jumlah)} perlu ACC`, link: "/finance/reimburse" });
  await logActivity(ctx, { action: "CREATE", entity: "Klaim", entityId: k.id, after: { jenis: "REIMBURSE", jumlah } }).catch(() => null);
  revalidatePath("/sales/dashboard");
  return { ok: true };
}

/** Pengajuan kasbon staf → ACC Finance → otomatis masuk Kasbon (dipotong dari gaji, bisa dicicil). jam = jumlah bulan cicilan. */
export async function ajukanKasbon(d: { jumlah: number; bulan: number; ket: string }): Promise<Res> {
  const ctx = await requireAuth();
  const jumlah = Math.round(Number(d.jumlah) || 0), bulan = Math.round(Number(d.bulan) || 0);
  if (jumlah <= 0 || bulan < 1 || bulan > 12 || !d.ket.trim()) return { ok: false, message: "Isi jumlah, cicilan (1–12 bulan) & keperluan." };
  const hari = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }) + "T00:00:00Z");
  const k = await prisma.klaim.create({ data: { userId: ctx.userId, jenis: "KASBON", tanggal: hari, jumlah, jam: bulan, ket: d.ket.trim().slice(0, 300) } });
  const u = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { fullName: true } });
  await notifyRole("FINANCE", { type: "klaim", title: `Kasbon ${u?.fullName ?? ""} ${rp(jumlah)} perlu ACC`, link: "/finance/reimburse" });
  await logActivity(ctx, { action: "CREATE", entity: "Klaim", entityId: k.id, after: { jenis: "KASBON", jumlah, bulan } }).catch(() => null);
  revalidatePath("/sales/dashboard");
  return { ok: true };
}

/** Finance ACC kasbon → baris Kasbon (cicilan = jumlah ÷ bulan), dipotong otomatis di slip gaji berikutnya. */
export async function accKasbon(id: string): Promise<Res> {
  const ctx = await requireFinance();
  const k = await prisma.klaim.findUnique({ where: { id }, include: { user: { select: { fullName: true } } } });
  if (!k || k.jenis !== "KASBON" || k.status !== "PENDING" || !k.jumlah) return { ok: false, message: "Pengajuan tidak ada / sudah diproses." };
  const u = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { fullName: true } });
  const cicilan = Math.ceil(k.jumlah / Math.max(1, k.jam ?? 1));
  // ponytail: pencairan kasbon belum dijurnal (piutang karyawan); Finance catat manual di Akuntansi bila perlu.
  await prisma.$transaction([
    prisma.kasbon.create({ data: { userId: k.userId, jumlah: k.jumlah, cicilan, sisa: k.jumlah, ket: k.ket, oleh: u?.fullName } }),
    prisma.klaim.update({ where: { id }, data: { status: "DISETUJUI", reviewBy: ctx.userId, reviewAt: new Date() } }),
  ]);
  await prisma.notification.create({ data: { userId: k.userId, type: "klaim", title: `Kasbon ${rp(k.jumlah)} disetujui`, body: `Dipotong ${rp(cicilan)} per gaji`, link: "/sales/dashboard" } });
  await logActivity(ctx, { action: "UPDATE", entity: "Klaim", entityId: id, after: { status: "DISETUJUI", cicilan } }).catch(() => null);
  revalidatePath("/finance/reimburse");
  return { ok: true };
}

export async function batalKlaim(id: string): Promise<Res> {
  const ctx = await requireAuth();
  const n = await prisma.klaim.deleteMany({ where: { id, userId: ctx.userId, status: "PENDING" } });
  revalidatePath("/sales/dashboard");
  return n.count ? { ok: true } : { ok: false, message: "Pengajuan sudah diproses." };
}

/** Kepala Cabang: ACC / tolak lembur staf cabangnya. Disetujui → masuk slip gaji periode itu. */
export async function reviewLembur(id: string, setuju: boolean, catatan = "", telatMenit = 0): Promise<Res> {
  const ctx = await requireHeadBranch();
  const k = await prisma.klaim.findUnique({ where: { id }, include: { user: { select: { branchId: true } } } });
  if (!k || k.jenis !== "LEMBUR" || k.status !== "PENDING") return { ok: false, message: "Pengajuan tidak ada / sudah diproses." };
  if (!isSuperRole(ctx.activeRole) && k.user.branchId !== ctx.branchId) return { ok: false, message: "Bukan staf cabangmu." };
  // Telat lembur (Revisi 2): jam dibayar = jam jadwal − menit telat (upah lembur sesuai menit aktual).
  const telat = setuju ? Math.min(Math.max(0, Math.round(Number(telatMenit) || 0)), Math.round((k.jam ?? 0) * 60)) : 0;
  const jam = telat ? Math.max(0, (k.jam ?? 0) - telat / 60) : k.jam;
  const cat = [telat ? `Telat ${telat} menit (jadwal ${k.jam} jam)` : "", catatan.trim()].filter(Boolean).join(" · ") || null;
  await prisma.klaim.update({ where: { id }, data: { status: setuju ? "DISETUJUI" : "DITOLAK", jam, reviewBy: ctx.userId, reviewAt: new Date(), catatan: cat } });
  await prisma.notification.create({ data: { userId: k.userId, type: "klaim", title: `Lembur ${k.jam} jam ${setuju ? "disetujui" : "ditolak"}`, body: cat, link: "/sales/dashboard" } });
  await logActivity(ctx, { action: "UPDATE", entity: "Klaim", entityId: id, after: { status: setuju ? "DISETUJUI" : "DITOLAK" } }).catch(() => null);
  revalidatePath("/sales/dashboard");
  return { ok: true };
}

/** Finance: bayar reimbursement dari rekening → jurnal beban (D) / bank (K). */
export async function bayarReimburse(id: string, rekening: string, tanggal: string): Promise<Res> {
  const ctx = await requireFinance();
  const k = await prisma.klaim.findUnique({ where: { id }, include: { user: { select: { fullName: true } } } });
  if (!k || k.jenis !== "REIMBURSE" || k.status !== "PENDING" || !k.jumlah) return { ok: false, message: "Pengajuan tidak ada / sudah diproses." };
  if (!TGL.test(tanggal)) return { ok: false, message: "Pilih tanggal bayar." };
  const { petaSemua, rekeningBayar, simpanJurnal } = await import("@/server/akuntansi");
  if (!(await rekeningBayar()).some((r) => r.kode === rekening)) return { ok: false, message: "Rekening tidak valid." };
  const peta = await petaSemua();
  const beban = peta.get("beban:reimburse") ?? peta.get("beban:lain");
  if (!beban) return { ok: false, message: "Akun beban belum diatur (Jurnal Otomatis: beban:lain)." };
  try {
    await simpanJurnal({
      tanggal: new Date(`${tanggal}T12:00:00+07:00`), ket: `Reimbursement ${k.user.fullName}: ${k.ket}`, sumber: "REIMBURSE", refId: k.id, userId: ctx.userId,
      baris: [{ akun: beban, debit: k.jumlah, kredit: 0 }, { akun: rekening, debit: 0, kredit: k.jumlah }],
    });
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Gagal mencatat jurnal." };
  }
  await prisma.klaim.update({ where: { id }, data: { status: "DISETUJUI", reviewBy: ctx.userId, reviewAt: new Date() } });
  await prisma.notification.create({ data: { userId: k.userId, type: "klaim", title: `Reimbursement ${rp(k.jumlah)} dibayar`, link: "/sales/dashboard" } });
  await logActivity(ctx, { action: "UPDATE", entity: "Klaim", entityId: id, after: { status: "DISETUJUI", rekening } }).catch(() => null);
  revalidatePath("/finance/reimburse");
  return { ok: true };
}

export async function tolakReimburse(id: string, catatan: string): Promise<Res> {
  const ctx = await requireFinance();
  const n = await prisma.klaim.updateMany({ where: { id, jenis: { in: ["REIMBURSE", "KASBON"] }, status: "PENDING" }, data: { status: "DITOLAK", reviewBy: ctx.userId, reviewAt: new Date(), catatan: catatan.trim() || null } });
  if (!n.count) return { ok: false, message: "Sudah diproses." };
  const k = await prisma.klaim.findUnique({ where: { id }, select: { userId: true, jumlah: true } });
  if (k) await prisma.notification.create({ data: { userId: k.userId, type: "klaim", title: `Pengajuan ${rp(k.jumlah ?? 0)} ditolak`, body: catatan || null, link: "/sales/dashboard" } });
  revalidatePath("/finance/reimburse");
  return { ok: true };
}

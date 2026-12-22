"use server";

import { prisma } from "@/server/db";
import { requireSalesInput, requireSales, requireFinance, requireOnlineSales, requireHeadBranch } from "@/server/auth/rbac";
import { logActivity } from "@/server/activity-log";
import { parseWIB } from "@/lib/datetime";
import { clientMeta } from "@/server/request-meta";
import { makeKey, putObject } from "@/server/storage";
import { notifyBosses, notifyRole, notifyBranchHeads } from "@/server/notify";
import { parseSalesNotaViaN8n, type SalesItem, type SalesPayment } from "@/server/n8n-sales";
import { REPORT_CATEGORIES, REPORT_LABEL, type ReportCategory } from "@/lib/sales-report";
import { sendGowa } from "@/server/wa";
import type { RoleCode } from "@/generated/prisma";

export type ActionResult = { ok: boolean; message?: string };

export type SalesScan = {
  ok: boolean;
  message?: string;
  photoKey?: string;
  parsed?: {
    notaNo: string | null;
    soldAt: string | null;
    branch: string | null;
    customer: string | null;
    salesman: string | null;
    employee: string | null;
    items: SalesItem[];
    subtotal: number;
    total: number;
    grandTotal: number;
    payments: SalesPayment[];
  };
  ocr?: boolean; // true bila n8n mengisi
};

/** Upload foto nota penjualan + ekstrak via n8n. Belum simpan DB (diedit dulu). */
export async function scanSalesNota(imageBase64: string, mimeType: string): Promise<SalesScan> {
  await requireSalesInput();
  if (!imageBase64) return { ok: false, message: "Foto nota kosong." };

  const key = makeKey("sales-nota", mimeType.includes("png") ? "png" : "jpg");
  try {
    await putObject(key, Buffer.from(imageBase64, "base64"), mimeType || "image/jpeg");
  } catch {
    return { ok: false, message: "Gagal simpan foto nota." };
  }

  const parsed = await parseSalesNotaViaN8n(imageBase64, mimeType);
  return {
    ok: true,
    photoKey: key,
    parsed: parsed ?? {
      notaNo: null, soldAt: null, branch: null, customer: null, salesman: null, employee: null,
      items: [], subtotal: 0, total: 0, grandTotal: 0, payments: [],
    },
    ocr: parsed !== null,
  };
}

/** Upload foto produk tambahan (tak dibaca AI). Return key storage. */
export async function uploadSalesPhoto(imageBase64: string, mimeType: string): Promise<{ ok: boolean; key?: string; message?: string }> {
  await requireSalesInput();
  if (!imageBase64) return { ok: false, message: "Foto kosong." };
  const key = makeKey("sales-produk", mimeType.includes("png") ? "png" : "jpg");
  try {
    await putObject(key, Buffer.from(imageBase64, "base64"), mimeType || "image/jpeg");
  } catch {
    return { ok: false, message: "Gagal simpan foto." };
  }
  return { ok: true, key };
}

type SaveInput = {
  photoKey: string;
  productPhotoKeys?: string[];
  notaNo?: string | null;
  soldAt?: string | null; // ISO; kosong → sekarang
  customer?: string | null;
  phone?: string | null;
  salesman?: string | null;
  employee?: string | null;
  items: SalesItem[];
  subtotal: number;
  total: number;
  grandTotal: number;
  payments: SalesPayment[];
  channel?: "online" | "offline";
  branch?: string | null; // cabang dari nota (hasil OCR / edit)
};

// Cocokkan teks cabang dari nota ke Branch. "Yogyakarta" → Jogja. "Office" tak dirutekan.
async function resolveBranchFromText(text: string | null): Promise<{ id: string | null; name: string | null }> {
  if (!text?.trim()) return { id: null, name: null };
  const t = text.toLowerCase().replace(/yogyakarta|yogya/g, "jogja");
  const branches = await prisma.branch.findMany({ select: { id: true, name: true } });
  for (const b of branches) {
    const city = b.name.toLowerCase().split(/\s+/).pop() ?? "";
    if (city && city !== "office" && t.includes(city)) return { id: b.id, name: b.name };
  }
  return { id: null, name: null };
}

const clean = (v: string | null | undefined, max: number) => (v?.trim() ? v.trim().slice(0, max) : null);
// Normalkan nomor WA pelanggan ke 62xxxx (loyalty Ace Points). Tak valid → null.
const normPhone = (v: string | null | undefined): string | null => {
  const d = (v ?? "").replace(/\D/g, "");
  if (!d) return null;
  const n = d.startsWith("62") ? d : d.startsWith("0") ? "62" + d.slice(1) : d.startsWith("8") ? "62" + d : d;
  return n.length >= 9 && n.length <= 15 ? n : null;
};
const int = (v: number) => Math.max(0, Math.round(v) || 0);
const mapItems = (items: SalesItem[]) =>
  (items ?? [])
    .filter((i) => i.name?.trim())
    .map((i) => ({
      name: i.name.trim().slice(0, 200),
      qty: Math.max(1, Math.round(i.qty) || 1),
      price: int(i.price),
      total: int(i.total), // net; 0 utk diskon 100%
      note: clean(i.note, 300),
    }));
const mapPayments = (pays: SalesPayment[]) =>
  (pays ?? []).filter((p) => int(p.amount) > 0).map((p) => ({ method: (p.method || "-").slice(0, 60), amount: int(p.amount) }));

/** Simpan rekap penjualan → masuk ke Finance. */
export async function saveSalesReport(input: SaveInput): Promise<ActionResult> {
  const ctx = await requireSalesInput();
  if (!input.photoKey) return { ok: false, message: "Foto nota wajib." };
  const channel = input.channel === "online" ? "online" : "offline";
  // Routing ACC Kepala Cabang = cabang SALES yang input (ctx.branchId), bukan teks nota.
  // Nota OCR bisa salah kota → ACC nyasar. Fallback: teks nota, lalu teks mentah (hanya Direksi bisa ACC).
  let branchId: string | null = null;
  let branchName: string | null = null;
  if (channel === "offline") {
    if (ctx.branchId) {
      const br = await prisma.branch.findUnique({ where: { id: ctx.branchId }, select: { name: true } });
      branchId = ctx.branchId;
      branchName = br?.name ?? null;
    } else {
      const det = await resolveBranchFromText(input.branch ?? null);
      branchId = det.id;
      branchName = det.name ?? clean(input.branch, 120);
    }
  }
  // Offline: langsung disetujui tanpa ACC (18 Des 2026). Online: ACC Order Specialist (approvedAt null dulu).
  const items = (input.items ?? []).filter((i) => i.name?.trim());
  if (items.length === 0 && input.grandTotal <= 0) return { ok: false, message: "Isi minimal 1 item atau total." };

  // Nomor telepon = identitas pelanggan untuk poin member. Nota offline wajib ada nomor.
  const phone = normPhone(input.phone);
  if (channel === "offline" && !phone) return { ok: false, message: "Nomor telepon pelanggan wajib — untuk poin member." };

  const soldAt = input.soldAt && !Number.isNaN(Date.parse(input.soldAt)) ? parseWIB(input.soldAt) : new Date();
  if (channel === "online") {
    // Nota otomatis dari pesanan marketplace/web (photoKey "") yang sama → digabung: input staf (ada foto) menggantikan
    const wib = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
    const gt = int(input.grandTotal) || int(input.total);
    const no = clean(input.notaNo, 60);
    const auto = (await prisma.salesReport.findMany({
      where: { channel: "online", photoKey: "", soldAt: { gte: new Date(soldAt.getTime() - 2 * 86_400_000), lte: new Date(soldAt.getTime() + 2 * 86_400_000) } },
      select: { id: true, notaNo: true, soldAt: true, grandTotal: true, approvedAt: true },
    })).find((a) => (no && a.notaNo === no) || (wib(a.soldAt) === wib(soldAt) && a.grandTotal === gt));
    if (auto?.approvedAt) return { ok: false, message: `Pesanan ini sudah tercatat otomatis & disetujui (${auto.notaNo}). Tidak perlu input lagi.` };
    if (auto) await prisma.salesReport.delete({ where: { id: auto.id } });
  }

  const rep = await prisma.salesReport.create({
    data: {
      notaNo: clean(input.notaNo, 60),
      soldAt,
      customer: clean(input.customer, 120),
      phone,
      salesman: clean(input.salesman, 120),
      employee: clean(input.employee, 120),
      items: items.map((i) => ({
        name: i.name.trim().slice(0, 200),
        qty: Math.max(1, Math.round(i.qty) || 1),
        price: int(i.price),
        total: int(i.total),
        note: clean(i.note, 300),
      })),
      subtotal: int(input.subtotal),
      total: int(input.total),
      grandTotal: int(input.grandTotal) || int(input.total),
      payments: (input.payments ?? [])
        .filter((p) => int(p.amount) > 0)
        .map((p) => ({ method: (p.method || "-").slice(0, 60), amount: int(p.amount) })),
      channel,
      branchName,
      branchId,
      ...(channel === "offline"
        ? { approvedAt: new Date(), approvedById: ctx.userId, branchApprovedAt: new Date(), branchApprovedById: ctx.userId }
        : { approvedAt: null }),
      photoKey: input.photoKey,
      productPhotoKeys: (input.productPhotoKeys ?? []).slice(0, 20),
      createdById: ctx.userId,
    },
  });

  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "sales_report", entity: "SalesReport", entityId: rep.id });
  const rupiah = new Intl.NumberFormat("id-ID").format(rep.grandTotal);
  if (channel !== "offline") {
    // Online: minta ACC Order Specialist dulu.
    await notifyRole("ORDER_SPECIALIST", {
      type: "sales_pending",
      title: `Penjualan online perlu ACC: Rp ${rupiah}${rep.salesman ? ` · ${rep.salesman}` : ""}`,
      link: "/penjualan-online",
    });
  }
  return { ok: true };
}

/** Admin/Boss: setujui penjualan online → masuk Finance. */
export async function approveOnlineSales(id: string): Promise<ActionResult> {
  const ctx = await requireOnlineSales();
  if (!id) return { ok: false, message: "ID kosong." };
  const rep = await prisma.salesReport.findUnique({
    where: { id },
    select: { id: true, channel: true, approvedAt: true, grandTotal: true },
  });
  if (!rep) return { ok: false, message: "Nota tidak ditemukan." };
  if (rep.channel !== "online") return { ok: false, message: "Hanya penjualan online." };
  if (rep.approvedAt) return { ok: false, message: "Sudah disetujui." };

  // Online tak punya Kepala Cabang; ACC Order Specialist sekalian tutup report yang terbuka.
  // Report salah-input tetap terbuka sampai dibenarkan Kepala Cabang (dulu ikut tertutup diam-diam saat ACC).
  await prisma.salesReport.update({ where: { id }, data: { approvedAt: new Date(), approvedById: ctx.userId } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "sales_online_approve", entity: "SalesReport", entityId: id });
  await notifyBosses({
    type: "sales_report",
    title: `Penjualan online disetujui: Rp ${new Intl.NumberFormat("id-ID").format(rep.grandTotal)}`,
    link: "/finance/penjualan",
  });
  return { ok: true };
}

/** Admin/Boss: tolak penjualan online (hapus, belum masuk Finance). */
export async function rejectOnlineSales(id: string): Promise<ActionResult> {
  const ctx = await requireOnlineSales();
  if (!id) return { ok: false, message: "ID kosong." };
  const rep = await prisma.salesReport.findUnique({
    where: { id },
    select: { id: true, channel: true, approvedAt: true },
  });
  if (!rep) return { ok: false, message: "Nota tidak ditemukan." };
  if (rep.channel !== "online") return { ok: false, message: "Hanya penjualan online." };
  if (rep.approvedAt) return { ok: false, message: "Sudah disetujui, tak bisa ditolak." };

  await prisma.salesReport.delete({ where: { id } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "sales_online_reject", entity: "SalesReport", entityId: id });
  return { ok: true };
}

/** Kepala Cabang: ACC penjualan offline cabangnya → langsung disetujui (ACC Finance dihapus 18 Des 2026). */
export async function approveBranchSalesReport(id: string): Promise<ActionResult> {
  const ctx = await requireHeadBranch();
  if (!id) return { ok: false, message: "ID kosong." };
  const rep = await prisma.salesReport.findUnique({
    where: { id },
    select: { id: true, channel: true, branchId: true, branchApprovedAt: true, grandTotal: true, reportAt: true, reportResolvedAt: true },
  });
  if (!rep) return { ok: false, message: "Nota tidak ditemukan." };
  if (rep.channel !== "offline") return { ok: false, message: "Hanya penjualan offline." };
  if (ctx.branchId && rep.branchId !== ctx.branchId) return { ok: false, message: "Beda cabang." };
  if (rep.branchApprovedAt) return { ok: false, message: "Sudah di-ACC cabang." };
  if (rep.reportAt && !rep.reportResolvedAt) return { ok: false, message: "Ada report salah-input. Benarkan dulu sebelum ACC." };

  const now = new Date();
  await prisma.salesReport.update({ where: { id }, data: { branchApprovedAt: now, branchApprovedById: ctx.userId, approvedAt: now, approvedById: ctx.userId } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "sales_branch_approve", entity: "SalesReport", entityId: id });
  return { ok: true };
}

/** Kepala Cabang: tolak penjualan offline cabangnya (hapus, sebelum Finance). */
export async function rejectBranchSalesReport(id: string): Promise<ActionResult> {
  const ctx = await requireHeadBranch();
  if (!id) return { ok: false, message: "ID kosong." };
  const rep = await prisma.salesReport.findUnique({
    where: { id },
    select: { id: true, channel: true, branchId: true, branchApprovedAt: true, approvedAt: true },
  });
  if (!rep) return { ok: false, message: "Nota tidak ditemukan." };
  if (rep.channel !== "offline") return { ok: false, message: "Hanya penjualan offline." };
  if (ctx.branchId && rep.branchId !== ctx.branchId) return { ok: false, message: "Beda cabang." };
  if (rep.approvedAt) return { ok: false, message: "Sudah di-ACC Finance, tak bisa ditolak." };

  await prisma.salesReport.delete({ where: { id } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "sales_branch_reject", entity: "SalesReport", entityId: id });
  return { ok: true };
}

/** Finance/Boss/Admin: ACC tahap 2 penjualan offline → masuk rekap Finance. */
export async function approveSalesReport(id: string): Promise<ActionResult> {
  const ctx = await requireFinance();
  if (!id) return { ok: false, message: "ID kosong." };
  const rep = await prisma.salesReport.findUnique({
    where: { id },
    select: { id: true, channel: true, branchId: true, branchApprovedAt: true, approvedAt: true, grandTotal: true },
  });
  if (!rep) return { ok: false, message: "Nota tidak ditemukan." };
  if (rep.channel !== "offline") return { ok: false, message: "Hanya penjualan offline yang perlu ACC." };
  if (!rep.branchApprovedAt) return { ok: false, message: "Belum di-ACC Kepala Cabang." };
  if (rep.approvedAt) return { ok: false, message: "Sudah disetujui." };

  await prisma.salesReport.update({
    where: { id },
    data: { approvedAt: new Date(), approvedById: ctx.userId },
  });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "sales_report_approve", entity: "SalesReport", entityId: id });
  await notifyBosses({
    type: "sales_report",
    title: `Penjualan disetujui cabang: Rp ${new Intl.NumberFormat("id-ID").format(rep.grandTotal)}`,
    link: "/finance/penjualan",
  });
  return { ok: true };
}

/** Finance/Boss/Admin: tolak penjualan offline (hapus, belum masuk Finance). */
export async function rejectSalesReport(id: string): Promise<ActionResult> {
  const ctx = await requireFinance();
  if (!id) return { ok: false, message: "ID kosong." };
  const rep = await prisma.salesReport.findUnique({
    where: { id },
    select: { id: true, channel: true, approvedAt: true },
  });
  if (!rep) return { ok: false, message: "Nota tidak ditemukan." };
  if (rep.channel !== "offline") return { ok: false, message: "Hanya penjualan offline." };
  if (rep.approvedAt) return { ok: false, message: "Sudah disetujui, tak bisa ditolak." };

  await prisma.salesReport.delete({ where: { id } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "sales_report_reject", entity: "SalesReport", entityId: id });
  return { ok: true };
}

/** Sales (pemilik nota): lapor salah-input. Masuk ke Kepala Cabang (blokir ACC) +
 *  role sekunder: TENAGA_PENJUAL/STOK → Stok (PEMBAYARAN: Kepala Cabang + HR saja). */
export async function reportSalesError(id: string, category: string, note: string): Promise<ActionResult> {
  const ctx = await requireSales();
  if (!id) return { ok: false, message: "ID kosong." };
  const cat = category as ReportCategory;
  if (!REPORT_CATEGORIES.includes(cat)) return { ok: false, message: "Pilih jenis kesalahan." };
  const ket = note?.trim();
  if (!ket) return { ok: false, message: "Isi keterangan kesalahan." };

  const rep = await prisma.salesReport.findUnique({
    where: { id },
    select: { id: true, createdById: true, branchId: true, reportAt: true, reportResolvedAt: true, grandTotal: true, salesman: true },
  });
  if (!rep) return { ok: false, message: "Nota tidak ditemukan." };
  const isSuper = ctx.activeRole === "BOSS" || ctx.activeRole === "ADMIN";
  if (!isSuper && rep.createdById !== ctx.userId) return { ok: false, message: "Hanya pemilik nota yang bisa lapor." };
  if (rep.reportAt && !rep.reportResolvedAt) return { ok: false, message: "Sudah ada report terbuka di nota ini." };

  await prisma.salesReport.update({
    where: { id },
    data: { reportCategory: cat, reportNote: ket.slice(0, 500), reportById: ctx.userId, reportAt: new Date(), reportResolvedAt: null },
  });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "sales_report_error", entity: "SalesReport", entityId: id });
  const rupiah = new Intl.NumberFormat("id-ID").format(rep.grandTotal);
  const pelapor = (await prisma.user.findUnique({ where: { id: ctx.userId }, select: { fullName: true } }))?.fullName ?? "-";
  const title = `Report salah-input (${REPORT_LABEL[cat]}): Rp ${rupiah}${rep.salesman ? ` · ${rep.salesman}` : ""}`;
  const body = `Dilaporkan oleh ${pelapor}: ${ket}`.slice(0, 200);
  const secondary: RoleCode | null = cat === "PEMBAYARAN" ? null : "STOCK_ROOM";
  await notifyBranchHeads(rep.branchId, { type: "sales_report_error", title, body, link: "/cabang/approval-penjualan" });
  if (secondary) await notifyRole(secondary, { type: "sales_report_error", title, body, link: "/stok/report-penjualan" });
  await notifyRole("HR", { type: "sales_report_error", title, body, link: "/hr/report-penjualan" });

  // WA via GOWA ke Kepala Cabang cabang itu + Stok (kecuali PEMBAYARAN).
  const recipients = await prisma.userRole.findMany({
    where: {
      user: { isActive: true, waNumber: { not: "" } },
      OR: [
        { role: { code: "HEAD_BRANCH" }, user: { branchId: rep.branchId ?? "__none__" } },
        ...(secondary ? [{ role: { code: secondary } }] : []),
      ],
    },
    select: { user: { select: { waNumber: true } } },
  });
  const waMsg =
    `*Report Salah-Input Penjualan*\n` +
    `Jenis: ${REPORT_LABEL[cat]}\n` +
    `Dilaporkan oleh: ${pelapor}\n` +
    `Nominal: Rp ${rupiah}${rep.salesman ? `\nSales: ${rep.salesman}` : ""}\n` +
    `Keterangan: ${ket}\n\n` +
    `Cek detail datanya di dashboard Tirtonichub.`;
  const nums = [...new Set(recipients.map((r) => r.user.waNumber).filter(Boolean))];
  await Promise.allSettled(nums.map((n) => sendGowa(n, waMsg)));
  return { ok: true };
}

type UpdateInput = {
  id: string;
  notaNo?: string | null;
  soldAt?: string | null;
  customer?: string | null;
  phone?: string | null;
  salesman?: string | null;
  employee?: string | null;
  items: SalesItem[];
  subtotal: number;
  total: number;
  grandTotal: number;
  payments: SalesPayment[];
};

/** Edit satu nota penjualan (Finance/Boss). */
export async function updateSalesReport(input: UpdateInput): Promise<ActionResult> {
  const ctx = await requireFinance();
  if (!input.id) return { ok: false, message: "ID kosong." };
  const exists = await prisma.salesReport.findUnique({ where: { id: input.id }, select: { id: true } });
  if (!exists) return { ok: false, message: "Nota tidak ditemukan." };

  const items = mapItems(input.items);
  if (items.length === 0 && input.grandTotal <= 0) return { ok: false, message: "Isi minimal 1 item atau total." };
  const soldAt = input.soldAt && !Number.isNaN(Date.parse(input.soldAt)) ? parseWIB(input.soldAt) : undefined;

  await prisma.salesReport.update({
    where: { id: input.id },
    data: {
      notaNo: clean(input.notaNo, 60),
      ...(soldAt ? { soldAt } : {}),
      customer: clean(input.customer, 120),
      phone: normPhone(input.phone),
      salesman: clean(input.salesman, 120),
      employee: clean(input.employee, 120),
      items,
      subtotal: int(input.subtotal),
      total: int(input.total),
      grandTotal: int(input.grandTotal) || int(input.total),
      payments: mapPayments(input.payments),
    },
  });

  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "sales_report_edit", entity: "SalesReport", entityId: input.id });
  return { ok: true };
}

/** Kepala Cabang: benarkan nota yang di-report lalu tandai beres → ACC bisa lanjut. */
export async function fixSalesReport(input: UpdateInput): Promise<ActionResult> {
  const ctx = await requireHeadBranch();
  if (!input.id) return { ok: false, message: "ID kosong." };
  const rep = await prisma.salesReport.findUnique({
    where: { id: input.id },
    select: { id: true, branchId: true, reportAt: true, reportResolvedAt: true },
  });
  if (!rep) return { ok: false, message: "Nota tidak ditemukan." };
  const isSuper = ctx.activeRole === "BOSS" || ctx.activeRole === "ADMIN";
  if (!isSuper && ctx.branchId && rep.branchId !== ctx.branchId) return { ok: false, message: "Beda cabang." };
  if (!rep.reportAt || rep.reportResolvedAt) return { ok: false, message: "Tak ada report terbuka." };

  const items = mapItems(input.items);
  if (items.length === 0 && input.grandTotal <= 0) return { ok: false, message: "Isi minimal 1 item atau total." };
  const soldAt = input.soldAt && !Number.isNaN(Date.parse(input.soldAt)) ? parseWIB(input.soldAt) : undefined;

  await prisma.salesReport.update({
    where: { id: input.id },
    data: {
      notaNo: clean(input.notaNo, 60),
      ...(soldAt ? { soldAt } : {}),
      customer: clean(input.customer, 120),
      phone: normPhone(input.phone),
      salesman: clean(input.salesman, 120),
      employee: clean(input.employee, 120),
      items,
      subtotal: int(input.subtotal),
      total: int(input.total),
      grandTotal: int(input.grandTotal) || int(input.total),
      payments: mapPayments(input.payments),
      reportResolvedAt: new Date(),
    },
  });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "sales_report_fix", entity: "SalesReport", entityId: input.id });
  return { ok: true };
}

/** Hapus satu nota penjualan (Finance/Boss). Foto di storage dibiarkan (dibersihkan terpisah bila perlu). */
export async function deleteSalesReport(id: string): Promise<ActionResult> {
  const ctx = await requireFinance();
  if (!id) return { ok: false, message: "ID kosong." };
  const rep = await prisma.salesReport.findUnique({ where: { id }, select: { id: true } });
  if (!rep) return { ok: false, message: "Nota tidak ditemukan." };
  await prisma.salesReport.delete({ where: { id } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "sales_report_delete", entity: "SalesReport", entityId: id });
  return { ok: true };
}

/** Tandai nota sudah dicek Finance → AkSetting "penjualan:dicek" = { id: { by, at } } (siapa & kapan, dilihat Kepala Cabang). */
export async function tandaiDicek(id: string, dicek: boolean): Promise<ActionResult> {
  const ctx = await requireFinance();
  if (!id) return { ok: false, message: "ID kosong." };
  // ponytail: satu baris AkSetting berisi map id→{by,at}; cukup untuk Finance. Pindah ke kolom bila ribuan & sering diubah.
  const key = "penjualan:dicek";
  const map = await bacaDicek();
  if (dicek) map[id] = { by: ctx.userId, at: new Date().toISOString() }; else delete map[id];
  const value = JSON.stringify(map);
  await prisma.akSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
  return { ok: true };
}

/** Baca tanda dicek. Format lama (array id) dibaca sebagai dicek tanpa info siapa/kapan. */
export async function bacaDicek(): Promise<Record<string, { by: string; at: string }>> {
  const row = await prisma.akSetting.findUnique({ where: { key: "penjualan:dicek" } });
  if (!row) return {};
  const v = JSON.parse(row.value);
  if (Array.isArray(v)) return Object.fromEntries((v as string[]).map((id) => [id, { by: "", at: "" }]));
  return v as Record<string, { by: string; at: string }>;
}

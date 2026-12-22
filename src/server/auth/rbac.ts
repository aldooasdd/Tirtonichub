import { redirect } from "next/navigation";
import type { RoleCode } from "@/generated/prisma";
import { getSession } from "./session";
import { can } from "./permissions";

export { can };

export class UnauthorizedError extends Error {}
export class ForbiddenError extends Error {
  constructor(msg = "Tidak diizinkan") {
    super(msg);
  }
}

export type AuthContext = {
  userId: string;
  sessionId: string;
  activeRole: RoleCode;
  allRoles: RoleCode[];
  branchId: string | null;
};

export function assert(condition: boolean): asserts condition {
  if (!condition) throw new ForbiddenError();
}

/** Untuk halaman: redirect ke login bila perlu. activeRole default otomatis (tanpa pilih). */
export async function requireAuth(): Promise<AuthContext> {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!s.activeRole) redirect("/login"); // tak punya role → tak bisa pakai dashboard
  return {
    userId: s.user.id,
    sessionId: s.sessionId,
    activeRole: s.activeRole,
    allRoles: s.roles,
    branchId: s.user.branchId,
  };
}

/** Untuk halaman khusus HR/Boss. */
export async function requireHr(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.manageEmployees));
  return ctx;
}

/** Rekrutmen: HR atau Kepala Cabang. */
export async function requireRecruitment(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.manageRecruitment));
  return ctx;
}

/** Payroll (gaji): Boss, Admin, HR. */
export async function requirePayroll(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.managePayroll));
  return ctx;
}

/** Finance/Boss: scan nota + produk mentah. */
export async function requireFinance(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.manageFinance));
  return ctx;
}

/** Stock Room/Boss: QC + stok. */
export async function requireStock(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.manageStock));
  return ctx;
}

/** Media/Boss: Tirtonic Studio (produksi konten). */
export async function requireMedia(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.manageMedia));
  return ctx;
}

/** Instagram (posting, insight): Tirtonic Channel atau Media. */
export async function requireIg(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some((r) => can.manageChannel(r) || can.manageMedia(r)));
  return ctx;
}

/** Dashboard Iklan: Channel, Media, atau Owner (Boss/Admin ada di keduanya). Ubah margin: can.manageReports (Boss/Admin). */
export const requireIklan = requireIg;

/** Sales/Boss: kirim rekap penjualan (foto nota). */
export async function requireSales(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.manageSales));
  return ctx;
}

/** Order Specialist/Boss: approve penjualan online dari Sales. */
export async function requireOnlineSales(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.manageOnlineSales));
  return ctx;
}

/** Sales/Admin/Boss: boleh input penjualan (dipakai action scan/simpan). */
export async function requireSalesInput(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.inputSales));
  return ctx;
}

/** Sales/Finance/Admin/Boss: boleh input pembelian/pengeluaran. */
export async function requireCashoutInput(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.inputCashout));
  return ctx;
}

/** Kepala Cabang/Boss: ACC penjualan offline cabang sebelum masuk Finance. */
export async function requireHeadBranch(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.approveBranchSales));
  return ctx;
}

/** Tirtonic Channel: kelola toko Shopee & Tokopedia. */
/** Inbox gabungan (WA, IG, FB, Shopee, Tokopedia): Tirtonic Channel atau Order Specialist. */
export async function requireInbox(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some((r) => can.manageChannel(r) || can.manageOnlineSales(r)));
  return ctx;
}

export async function requireChannel(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.manageChannel));
  return ctx;
}

/** Produk Master (Channel + Stock Room). */
export async function requireProduk(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.manageProduk));
  return ctx;
}

/** Untuk halaman laporan masuk (Admin/Boss). */
export async function requireReports(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.manageReports));
  return ctx;
}

/** WMS (gudang): kartu stok, transfer, opname, packing, penerimaan. */
export async function requireWms(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.manageWms));
  return ctx;
}

/** Fitur gudang yang dipakai bersama Tirtonic Channel & WMS (Stok Gudang, Pasangkan Tag, Data Tag, Cek SKU, Restok, Gudang & Pengiriman). */
export async function requireGudang(): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some((r) => can.manageChannel(r) || can.manageWms(r)));
  return ctx;
}

/** Akuntansi uji coba. bagian: finance (semua) | gudang | kasir. */
export async function requireAk(bagian: "finance" | "gudang" | "kasir" = "finance"): Promise<AuthContext> {
  const ctx = await requireAuth();
  const f = bagian === "gudang" ? can.akGudang : bagian === "kasir" ? can.akKasir : can.akFinance;
  assert(ctx.allRoles.some(f));
  return ctx;
}

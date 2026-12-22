import type { RoleCode } from "@/generated/prisma";

// Admin = super user (akses penuh seperti BOSS) → ikut di semua modul.
const HR_ROLES: RoleCode[] = ["BOSS", "ADMIN", "HR"];
const FINANCE_ROLES: RoleCode[] = ["BOSS", "ADMIN", "FINANCE"];
const STOCK_ROLES: RoleCode[] = ["BOSS", "ADMIN", "STOCK_ROOM"]; // Stock Room juga pegang QC
const MEDIA_ROLES: RoleCode[] = ["BOSS", "ADMIN", "MEDIA"]; // Tirtonic Studio (produksi konten)
const SALES_ROLES: RoleCode[] = ["BOSS", "ADMIN", "SALES", "HEAD_BRANCH"]; // buka halaman /sales (Kepala Cabang: lihat rekap cabangnya)
const ORDER_SPECIALIST_ROLES: RoleCode[] = ["BOSS", "ADMIN", "ORDER_SPECIALIST"]; // approve penjualan online
const SALES_INPUT_ROLES: RoleCode[] = ["BOSS", "ADMIN", "SALES"]; // input penjualan (offline/online)
const CASHOUT_INPUT_ROLES: RoleCode[] = ["BOSS", "ADMIN", "SALES", "FINANCE"]; // input pembelian/pengeluaran
const HEAD_BRANCH_ROLES: RoleCode[] = ["BOSS", "ADMIN", "HEAD_BRANCH"]; // ACC penjualan offline cabang sebelum masuk Finance
// Sumber: src/lib/roles.ts (menu & izin wajib sama).
// Menu Channel kini diatur matriks src/lib/akses.ts (requireMenu). Sisa guard lama = Owner saja.
const CHANNEL_ROLES: RoleCode[] = ["BOSS", "ADMIN"];
const PRODUK_ROLES: RoleCode[] = [...CHANNEL_ROLES, "STOCK_ROOM"]; // Produk Master saja (Stock Room ikut)
const WMS_ROLES: RoleCode[] = ["BOSS", "ADMIN", "WMS", "STOCK_ROOM", "ORDER_SPECIALIST", "HR", "HEAD_BRANCH"]; // WMS: gudang (kartu stok, transfer, opname, packing)
// Akuntansi uji coba (src/lib/roles.ts AK_*_ROLES).
const AK_FINANCE_ROLES: RoleCode[] = ["BOSS", "ADMIN", "FINANCE", "FINANCE_UJI"]; // samakan dengan src/lib/roles.ts
const AK_GUDANG_ROLES: RoleCode[] = [...AK_FINANCE_ROLES, "WMS_UJI"];
const AK_KASIR_ROLES: RoleCode[] = [...AK_FINANCE_ROLES, "KASIR_UJI"];
const PAYROLL_ROLES: RoleCode[] = ["BOSS", "ADMIN", "HR"]; // samakan dengan src/lib/roles.ts
const REPORT_ROLES: RoleCode[] = ["BOSS", "ADMIN"]; // nerima laporan error/pertanyaan dari karyawan

/** Izin murni (tanpa DB/next) — bisa diuji langsung. */
export const can = {
  manageEmployees: (role: RoleCode) => HR_ROLES.includes(role),
  manageRecruitment: (role: RoleCode) => HR_ROLES.includes(role) || HEAD_BRANCH_ROLES.includes(role), // Rekrutmen: HR + Kepala Cabang
  manageBranchSchedule: (role: RoleCode) => HR_ROLES.includes(role),
  approveRequest: (role: RoleCode) => HR_ROLES.includes(role),
  viewAllAttendance: (role: RoleCode) => HR_ROLES.includes(role), // Head Branch TIDAK (§11.1)
  viewSessions: (role: RoleCode) => HR_ROLES.includes(role),
  viewActivityLog: (role: RoleCode) => HR_ROLES.includes(role),

  // Finance: scan nota + kelola produk mentah. Stock Room: QC + stok.
  manageFinance: (role: RoleCode) => FINANCE_ROLES.includes(role),
  manageStock: (role: RoleCode) => STOCK_ROLES.includes(role),
  manageMedia: (role: RoleCode) => MEDIA_ROLES.includes(role),
  manageSales: (role: RoleCode) => SALES_ROLES.includes(role),
  manageOnlineSales: (role: RoleCode) => ORDER_SPECIALIST_ROLES.includes(role),
  inputSales: (role: RoleCode) => SALES_INPUT_ROLES.includes(role),
  inputCashout: (role: RoleCode) => CASHOUT_INPUT_ROLES.includes(role),
  approveBranchSales: (role: RoleCode) => HEAD_BRANCH_ROLES.includes(role),
  manageReports: (role: RoleCode) => REPORT_ROLES.includes(role),
  manageChannel: (role: RoleCode) => CHANNEL_ROLES.includes(role),
  manageProduk: (role: RoleCode) => PRODUK_ROLES.includes(role),
  manageWms: (role: RoleCode) => WMS_ROLES.includes(role),
  akFinance: (role: RoleCode) => AK_FINANCE_ROLES.includes(role),
  akGudang: (role: RoleCode) => AK_GUDANG_ROLES.includes(role),
  akKasir: (role: RoleCode) => AK_KASIR_ROLES.includes(role),
  managePayroll: (role: RoleCode) => PAYROLL_ROLES.includes(role),

  /** Atur role tertentu di akun targetUserId. Anti-eskalasi (PRD §3). */
  assignRole(
    ctx: { activeRole: RoleCode; userId: string },
    target: RoleCode,
    targetUserId: string,
  ): boolean {
    if (ctx.activeRole === "BOSS" || ctx.activeRole === "ADMIN") return true; // Boss/Admin: semua role
    if (ctx.activeRole !== "HR") return false;
    if (target === "BOSS" || target === "HR") return false; // HR tak boleh Boss/HR
    if (targetUserId === ctx.userId) return false; // HR tak boleh ubah akun sendiri
    return true;
  },
};

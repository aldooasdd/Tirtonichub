export const ROLE_CODES = [
  "BOSS",
  "MEDIA",
  "FINANCE",
  "STOCK_ROOM",
  "HR",
  "HEAD_BRANCH",
  "SALES",
  "ORDER_SPECIALIST",
  "ADMIN",
  "CHANNEL", // lama: dihapus 7 Des 2026 (brief hak akses), tak bisa ditugaskan lagi
  "WMS",
  "FINANCE_UJI", // uji coba akuntansi pengganti Accurate: nama sama, label kuning
  "WMS_UJI",
  "KASIR_UJI",
] as const;

/** Role yang bisa ditugaskan (CHANNEL lama tidak). */
export const ROLE_PILIHAN = ROLE_CODES.filter((r) => r !== "CHANNEL");

export type RoleCode = (typeof ROLE_CODES)[number];

export const ROLE_LABELS: Record<RoleCode, string> = {
  BOSS: "Direksi",
  MEDIA: "Media",
  FINANCE: "Finance",
  STOCK_ROOM: "Stok Room",
  HR: "Human Resource",
  HEAD_BRANCH: "Head Branch",
  SALES: "Sales",
  ORDER_SPECIALIST: "Order Specialist",
  ADMIN: "Admin",
  CHANNEL: "Tirtonic Channel (lama)",
  WMS: "WMS",
  FINANCE_UJI: "Finance",
  WMS_UJI: "WMS",
  KASIR_UJI: "Kasir",
};

/** Role uji coba akuntansi (pengganti Accurate): nama sama dengan role asli, tampil kuning. */
export const ROLE_UJI: RoleCode[] = ["FINANCE_UJI", "WMS_UJI", "KASIR_UJI"];
export const UJI_CLS = "text-yellow-500 dark:text-yellow-400";
/** Kelas teks label role (kuning untuk role uji coba). */
export const roleCls = (r: string) => ((ROLE_UJI as string[]).includes(r) ? UJI_CLS : "");
/** Akuntansi uji coba: Finance kuning pegang semua; WMS/Kasir kuning bagiannya saja. */
export const AK_FINANCE_ROLES: RoleCode[] = ["BOSS", "ADMIN", "FINANCE", "FINANCE_UJI"]; // Finance asli ikut: menu tetap grup kuning terpisah
export const AK_GUDANG_ROLES: RoleCode[] = [...AK_FINANCE_ROLES, "WMS_UJI"];
export const AK_KASIR_ROLES: RoleCode[] = [...AK_FINANCE_ROLES, "KASIR_UJI"];

// Admin = super user (akses penuh seperti BOSS) → ikut di semua modul.
/** Role yang punya modul HR (kelola karyawan, rekap, approval, dll). */
export const HR_ROLES: RoleCode[] = ["BOSS", "ADMIN", "HR"];
/** Payroll: gaji, THR, kasbon, slip — Boss, Admin, HR. */
export const PAYROLL_ROLES: RoleCode[] = ["BOSS", "ADMIN", "HR"];
/** Finance: scan nota + produk mentah. */
export const FINANCE_ROLES: RoleCode[] = ["BOSS", "ADMIN", "FINANCE"];
/** Stock Room: QC + stok. */
export const STOCK_ROLES: RoleCode[] = ["BOSS", "ADMIN", "STOCK_ROOM"];
/** Media: Tirtonic Studio (produksi konten). */
export const MEDIA_ROLES: RoleCode[] = ["BOSS", "ADMIN", "MEDIA"];
/** Sales: kirim rekap penjualan (foto nota). */
export const SALES_ROLES: RoleCode[] = ["BOSS", "ADMIN", "SALES"];
/** Admin: super user akses penuh. */
export const ADMIN_ROLES: RoleCode[] = ["BOSS", "ADMIN"];
/** Order Specialist: approve penjualan online dari Sales sebelum masuk Finance. */
export const ORDER_SPECIALIST_ROLES: RoleCode[] = ["BOSS", "ADMIN", "ORDER_SPECIALIST"];
/** Tirtonic Channel: kelola toko Shopee & Tokopedia dari dashboard. HR & Order Specialist ikut lihat (2026-11-09). */
export const CHANNEL_ROLES: RoleCode[] = ["BOSS", "ADMIN"]; // menu Channel diatur src/lib/akses.ts
/** Produk Master: Channel + Stock Room (2026-11-10). Samakan dengan PRODUK_ROLES di server/auth/permissions.ts. */
export const PRODUK_ROLES: RoleCode[] = [...CHANNEL_ROLES, "STOCK_ROOM"];
/** WMS (gudang): kartu stok, transfer cabang, opname, packing, penerimaan. Stock Room ikut. Samakan dengan WMS_ROLES di server/auth/permissions.ts. */
export const WMS_ROLES: RoleCode[] = ["BOSS", "ADMIN", "WMS", "STOCK_ROOM", "ORDER_SPECIALIST", "HR", "HEAD_BRANCH"]; // OS, HR & Head Branch ikut bantu (Cek Pasangan, opname); persetujuan tetap Boss/Admin
/** Kepala Cabang: ACC penjualan offline cabang sebelum masuk Finance. */
export const HEAD_BRANCH_ROLES: RoleCode[] = ["BOSS", "ADMIN", "HEAD_BRANCH"];

/** Boss tidak absen; role lain absen. (PRD §3) */
export function roleAttends(role: RoleCode): boolean {
  return role !== "BOSS";
}

/** Super user akses penuh: BOSS & ADMIN (dipakai cek scope "lihat/ubah semua", bukan hanya cabang sendiri). */
export function isSuperRole(role: string): boolean {
  return role === "BOSS" || role === "ADMIN";
}

/** Role aktif default (tanpa pilih manual): BOSS → ADMIN → role pertama. null bila tak punya role. */
export function pickDefaultRole(roles: RoleCode[]): RoleCode | null {
  if (roles.length === 0) return null;
  return roles.find((r) => r === "BOSS") ?? roles.find((r) => r === "ADMIN") ?? roles[0];
}

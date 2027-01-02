import {
  ShieldAlert,
  Camera,
  Home,
  Clock,
  FileText,
  Bell,
  User,
  Users,
  Building2,
  CalendarClock,
  ClipboardList,
  CheckSquare,
  Briefcase,
  ScrollText,
  MonitorSmartphone,
  Receipt,
  MessageSquare,
  Wallet,
  GraduationCap,
  ShoppingCart,
  Globe,
  ClipboardCheck,
  Boxes,
  Warehouse,
  Megaphone,
  Handshake,
  Cctv,
  Undo2,
  Star,
  AlertCircle,
  Inbox,
  Store,
  Tag,
  PackageSearch,
  ArrowLeftRight,
  PackageCheck,
  PackagePlus,
  BookOpen,
  Scale,
  Landmark,
  type LucideIcon,
  CircleDashed,
  Wrench,
  Banknote,
  HandCoins,
  SlidersHorizontal,
  Target,
  Repeat,
} from "lucide-react";
import { PAYROLL_ROLES, AK_FINANCE_ROLES, AK_GUDANG_ROLES, AK_KASIR_ROLES, HR_ROLES, FINANCE_ROLES, STOCK_ROLES, MEDIA_ROLES, SALES_ROLES, ORDER_SPECIALIST_ROLES, HEAD_BRANCH_ROLES, WMS_ROLES, ADMIN_ROLES, roleAttends, type RoleCode } from "./roles";
import { ABSEN_ON } from "./flags";
import { MENU, type Level } from "./akses";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** halaman di luar app Next (mis. UI statis /studio) → <a> biasa, muat ulang penuh */
  external?: boolean;
  /** sub-menu: tampil menjorok di bawah item sebelumnya (mis. File Master di bawah Inbox) */
  sub?: boolean;
};

export type NavGroup = {
  title?: string;
  /** role uji coba akuntansi: judul & ikon kuning, terpisah dari grup asli bernama sama */
  uji?: boolean;
  icon?: LucideIcon; // ikon di header grup (role)
  items: NavItem[];
};

/** Warna ikon header grup (biar tak hitam-putih). Dipakai sidebar & menu HP. */
export const GROUP_COLOR: Record<string, string> = {
  HR: "text-pink-500",
  Payslip: "text-green-600",
  Finance: "text-blue-500",
  Sales: "text-emerald-500",
  "Order Specialist": "text-violet-500",
  Cabang: "text-indigo-500",
  Stok: "text-amber-500",
  Media: "text-cyan-500",
  Admin: "text-red-500",
};

/** Menu sidebar sesuai role aktif. (PRD §6.1) */
export function navForRole(role: RoleCode): NavGroup[] {
  // Dashboard (goals, telat, pengajuan lembur/reimburse/kasbon, payslip) untuk semua staf (Revisi 2 Finance).
  const umum: NavItem[] = [{ label: "Beranda", href: "/beranda", icon: Home }, { label: "Dashboard Saya", href: "/sales/dashboard", icon: Target }];
  if (ABSEN_ON && roleAttends(role)) {
    umum.push({ label: "Absen", href: "/absen", icon: Clock });
    umum.push({ label: "Riwayat Absen", href: "/riwayat-absen", icon: ClipboardList });
  }
  umum.push({ label: "Pengajuan", href: "/pengajuan", icon: FileText });
  // Kalender pindah ke Beranda (tidak ada menu terpisah).
  umum.push({ label: "Notifikasi", href: "/notifikasi", icon: Bell });
  umum.push({ label: "File Master", href: "/file-master", icon: Camera }); // foto ril produk; sementara semua role bantu input
  umum.push({ label: "SDM++", href: "/sdm", icon: GraduationCap, external: true }); // app terpisah (seperti Studio): roadmap materi & workflow per role, semua orang
  umum.push({ label: "Lapor", href: "/lapor", icon: AlertCircle });
  umum.push({ label: "Profil", href: "/profil", icon: User });

  const groups: NavGroup[] = [{ items: umum }];

  if (ADMIN_ROLES.includes(role)) {
    groups.push({
      title: "Admin",
      icon: Inbox,
      items: [
        { label: "Laporan Masuk", href: "/admin/laporan", icon: Inbox },
        ...(role === "BOSS" ? [{ label: "Keamanan Chat", href: "/admin/keamanan-chat", icon: ShieldAlert }] : []),
        { label: "Hak Akses Peran", href: "/admin/peran", icon: ShieldAlert },
        { label: "Afiliator", href: "/admin/afiliator", icon: Handshake },
        { label: "Kinerja CCTV (simulasi)", href: "/admin/cctv", icon: Cctv },
        { label: "Aset", href: "/admin/aset", icon: Wrench },
      ],
    });
  }

  if (HR_ROLES.includes(role)) {
    groups.push({
      title: "HR",
      icon: Users,
      items: [
        { label: "Karyawan", href: "/hr/karyawan", icon: Users },
        { label: "Jadwal Kerja", href: "/hr/jadwal", icon: CalendarClock },
        ...(ABSEN_ON ? [{ label: "Rekap Absen", href: "/hr/rekap", icon: ClipboardList }] : []),
        { label: "Pengajuan Masuk", href: "/hr/approval", icon: CheckSquare },
        { label: "Rekrutmen", href: "/hr/rekrutmen", icon: Briefcase },
        { label: "Report Penjualan", href: "/hr/report-penjualan", icon: AlertCircle },
        { label: "Log Aktivitas", href: "/hr/log", icon: ScrollText },
        { label: "Sesi Aktif", href: "/hr/sesi", icon: MonitorSmartphone },
      ],
    });
  }

  if (PAYROLL_ROLES.includes(role)) {
    groups.push({
      title: "Payslip",
      icon: Banknote,
      items: [
        { label: "Gaji Bulanan", href: "/payroll", icon: Banknote },
        { label: "Data Gaji Karyawan", href: "/payroll/karyawan", icon: Users },
        { label: "Kasbon", href: "/payroll/kasbon", icon: HandCoins },
        { label: "Target Sales", href: "/payroll/target", icon: Target },
        { label: "Aturan Gaji", href: "/payroll/aturan", icon: SlidersHorizontal },
      ],
    });
  }

  // Finance: menu lama + akuntansi (pengganti Accurate) jadi satu grup (18 Des 2026).
  if (AK_FINANCE_ROLES.includes(role)) {
    const lama = FINANCE_ROLES.includes(role);
    groups.push({
      title: "Finance",
      uji: role === "FINANCE_UJI",
      icon: Wallet,
      items: [
        { label: "Ringkasan", href: "/akuntansi", icon: Home },
        ...(lama
          ? [
              { label: "Purchasing", href: "/finance", icon: Receipt },
              { label: "Input Pembelian", href: "/pembelian", icon: Wallet },
              { label: "Rekap Penjualan", href: "/finance/penjualan", icon: Receipt },
              { label: "Rekap Pembelian", href: "/finance/pembelian", icon: Wallet },
              { label: "Daily Sales", href: "/finance/kas", icon: Wallet },
              { label: "Monthly Sales", href: "/finance/bulanan", icon: Scale },
              { label: "Tutup Kasir", href: "/cabang/kontrol-kasir", icon: ShieldAlert },
              { label: "Reimburse & Kasbon", href: "/finance/reimburse", icon: Receipt },
            ]
          : []),
        { label: "Kas & Bank", href: "/akuntansi/kas", icon: Landmark },
        { label: "Jurnal", href: "/akuntansi/jurnal", icon: BookOpen },
        { label: "Jurnal Otomatis", href: "/akuntansi/otomatis", icon: ArrowLeftRight },
        { label: "Buku Besar", href: "/akuntansi/buku-besar", icon: ScrollText },
        { label: "Neraca", href: "/akuntansi/neraca", icon: Scale },
        { label: "Laba Rugi", href: "/akuntansi/laba-rugi", icon: FileText },
        { label: "Utang", href: "/akuntansi/utang", icon: Wallet },
        { label: "Piutang", href: "/akuntansi/piutang", icon: Receipt },
        { label: "Aset Tetap", href: "/akuntansi/aset", icon: Building2 },
        { label: "HPP Barang", href: "/akuntansi/hpp", icon: Tag },
        { label: "Daftar Akun", href: "/akuntansi/akun", icon: ClipboardList },
        { label: "Impor Accurate", href: "/akuntansi/impor", icon: PackagePlus },
      ],
    });
  }
  if (AK_GUDANG_ROLES.includes(role)) {
    groups.push({
      title: "WMS",
      uji: true,
      icon: PackageSearch,
      items: [{ label: "Barang Masuk & Nilai", href: "/akuntansi/gudang", icon: PackagePlus }],
    });
  }
  if (AK_KASIR_ROLES.includes(role)) {
    groups.push({
      title: "Kasir",
      uji: true,
      icon: ShoppingCart,
      items: [{ label: "Penjualan & Kas", href: "/akuntansi/kasir", icon: Receipt }],
    });
  }

  if (SALES_ROLES.includes(role)) {
    groups.push({
      title: "Sales",
      icon: ShoppingCart,
      items: [
        { label: "Input Penjualan", href: "/sales", icon: Receipt },
        { label: "Input Pembelian", href: "/pembelian", icon: Wallet },
        { label: "Foto Packing", href: "/sales/packing", icon: Camera },
      ],
    });
  }

  if (ORDER_SPECIALIST_ROLES.includes(role)) {
    groups.push({
      title: "Order Specialist",
      icon: Globe,
      items: [
        { label: "Approval Online", href: "/penjualan-online", icon: ClipboardCheck },
        { label: "Riwayat Penjualan", href: "/penjualan-online/riwayat", icon: Receipt },
        { label: "Cek Foto Packing", href: "/penjualan-online/packing", icon: PackageCheck },
        { label: "Pre-Order", href: "/penjualan-online/pre-order", icon: CalendarClock },
        { label: "Tukar Barang", href: "/penjualan-online/tukar-barang", icon: Repeat },
        { label: "After Sales", href: "/penjualan-online/after-sales", icon: Undo2 },
        { label: "Inbox", href: "/channel/inbox", icon: MessageSquare },
      ],
    });
  }

  if (WMS_ROLES.includes(role)) {
    groups.push({
      title: "WMS",
      icon: PackageSearch,
      items: [
        { label: "Kartu Stok", href: "/wms/kartu-stok", icon: ScrollText },
        { label: "Permintaan Barang", href: "/wms/permintaan", icon: ClipboardCheck },
        { label: "Transfer Cabang", href: "/wms/transfer", icon: ArrowLeftRight },
        { label: "Stock Opname", href: "/wms/opname", icon: ClipboardList },
        { label: "Packing", href: "/wms/packing", icon: PackageCheck },
        { label: "Barang Masuk", href: "/wms/terima", icon: PackagePlus },
        { label: "Retur", href: "/wms/retur", icon: Undo2 },
        { label: "Laporan WMS", href: "/wms/laporan", icon: FileText },
        { label: "Stok Gudang", href: "/channel/produk-quantity", icon: Warehouse },
        { label: "Restok", href: "/channel/produk/restok", icon: Boxes },
        { label: "Pasangkan Tag", href: "/channel/produk/tag", icon: Tag },
        { label: "Data Tag", href: "/channel/produk/tag/data", icon: ScrollText },
        { label: "Cek SKU", href: "/channel/produk/cek-sku", icon: ClipboardCheck },
        { label: "Gudang & Pengiriman", href: "/channel/gudang", icon: Warehouse },
      ],
    });
  }

  if (HEAD_BRANCH_ROLES.includes(role)) {
    groups.push({
      title: "Cabang",
      icon: Building2,
      items: [
        { label: "Report Salah-Input", href: "/cabang/approval-penjualan", icon: ClipboardCheck },
        { label: "Rekrutmen", href: "/hr/rekrutmen", icon: Briefcase },
        { label: "Rekap Penjualan", href: "/cabang/penjualan", icon: Receipt },
        { label: "Setor Tunai", href: "/cabang/setor-tunai", icon: Wallet },
        { label: "Kontrol Kasir", href: "/cabang/kontrol-kasir", icon: ShieldAlert },
      ],
    });
  }

  if (STOCK_ROLES.includes(role)) {
    groups.push({
      title: "Stok",
      icon: Warehouse,
      items: [
        { label: "Quality Control", href: "/stok/qc", icon: ClipboardCheck },
        { label: "Report Penjualan", href: "/stok/report-penjualan", icon: AlertCircle },
        { label: "Stok", href: "/stok", icon: Boxes },
        { label: "Produk Master", href: "/channel/produk", icon: Boxes },
        ...(role === "STOCK_ROOM" ? [{ label: "Retur Kasir", href: "/cabang/kontrol-kasir", icon: Undo2 }, { label: "After Sales", href: "/penjualan-online/after-sales", icon: Undo2 }] : []),
      ],
    });
  }

  if (MEDIA_ROLES.includes(role)) {
    groups.push({
      title: "Media",
      icon: MonitorSmartphone,
      items: [
        { label: "Tirtonic Studio", href: "/studio", icon: MonitorSmartphone, external: true },
        { label: "Instagram", href: "/channel/instagram", icon: Camera },
        { label: "Iklan", href: "/channel/iklan", icon: Megaphone },
        { label: "Insight Artikel", href: "/media/artikel", icon: BookOpen },
        { label: "Foto Afiliasi", href: "/media/foto-afiliasi", icon: Camera },
        { label: "File Master", href: "/file-master", icon: Camera },
      ],
    });
  }

  return groups;
}

/** Gabung menu semua role user (tanpa pilih role): grup dedup per judul, item dedup per href. */
export function navForRoles(roles: RoleCode[], akses?: Record<string, Level>): NavGroup[] {
  const out: NavGroup[] = [];
  const byKey = new Map<string, NavGroup>();
  for (const role of roles) {
    for (const g of navForRole(role)) {
      const key = (g.title ?? "__umum__") + (g.uji ? "·uji" : "");
      let grp = byKey.get(key);
      if (!grp) {
        grp = { title: g.title, uji: g.uji, icon: g.icon, items: [] };
        byKey.set(key, grp);
        out.push(grp);
      }
      for (const it of g.items) if (!grp.items.some((x) => x.href === it.href)) grp.items.push(it);
    }
  }
  if (akses) {
    // Menu Channel mengikuti matriks hak akses (src/lib/akses.ts): tanpa akses → hilang dari semua grup.
    // Grup "Tirtonic Channel" berisi menu yang boleh diakses; WMS tetap punya daftar gudangnya sendiri.
    const keyOf = new Map(MENU.map((m) => [m.href, m.key]));
    const boleh = (href: string) => {
      const k = keyOf.get(href);
      return !k || (akses[k] ?? "none") !== "none";
    };
    for (const g of out) g.items = g.items.filter((i) => boleh(i.href) && (g.title === "WMS" || !keyOf.has(i.href) || i.href.startsWith("/admin/")));
    const diWms = new Set(out.find((g) => g.title === "WMS" && !g.uji)?.items.map((i) => i.href) ?? []);
    const ch = MENU.filter((m) => !m.href.startsWith("/admin/") && boleh(m.href) && !diWms.has(m.href)).map((m) => ({ label: m.label, href: m.href, icon: MENU_ICON[m.key] ?? Store }));
    if (ch.length) out.push({ title: "Tirtonic Channel", icon: Store, items: ch });
    for (let i = out.length - 1; i > 0; i--) if (!out[i].items.length) out.splice(i, 1);
  }
  // File Master: di grup Media (tim Studio input foto) dan tepat di bawah Inbox (yang punya Inbox); tidak lagi di menu umum.
  const umum = out.find((g) => !g.title);
  const gi = out.find((g) => g.items.some((i) => i.href === "/channel/inbox"));
  const fm = umum?.items.findIndex((i) => i.href === "/file-master") ?? -1;
  if (umum && fm >= 0) {
    const [item] = umum.items.splice(fm, 1);
    if (gi) gi.items.splice(gi.items.findIndex((i) => i.href === "/channel/inbox") + 1, 0, { ...item, sub: true });
  }
  return out;
}

const MENU_ICON: Record<string, LucideIcon> = {
  pesanan: Store, inbox: MessageSquare, "status-wa": CircleDashed, instagram: Camera, ulasan: Star, retur: Undo2, refund: Undo2, pos: ShoppingCart,
  produk: Boxes, "produk-accurate": Boxes, "modal-produk": Wallet, "cek-sku": ClipboardCheck, tag: Tag, "data-tag": ScrollText, "stok-gudang": Warehouse, gudang: Warehouse,
  settlement: Wallet, saldo: Wallet, iklan: Megaphone, artikel: BookOpen, "cek-transfer": ClipboardCheck, rekap: ScrollText,
};

/** Bottom nav HP gabungan: Beranda, maks 3 item unik, Profil (≤5). */
export function bottomNavForRoles(roles: RoleCode[]): NavItem[] {
  const seen = new Set<string>();
  const uniq = roles.flatMap(bottomNavForRole).filter((i) => (seen.has(i.href) ? false : (seen.add(i.href), true)));
  const beranda = uniq.find((i) => i.href === "/beranda");
  const profil = uniq.find((i) => i.href === "/profil");
  const mid = uniq.filter((i) => i.href !== "/beranda" && i.href !== "/profil").slice(0, 3);
  return [...(beranda ? [beranda] : []), ...mid, ...(profil ? [profil] : [])];
}

/** Bottom nav HP: 5 item. (PRD §6.1) */
export function bottomNavForRole(role: RoleCode): NavItem[] {
  const items: NavItem[] = [{ label: "Beranda", href: "/beranda", icon: Home }];
  if (role === "SALES") {
    // Sales HP: ganti Absen → Input Pembelian; plus Input Penjualan (akses cepat).
    items.push({ label: "Input Pembelian", href: "/pembelian", icon: Wallet });
    items.push({ label: "Input Penjualan", href: "/sales", icon: Receipt });
  } else {
    if (ABSEN_ON && roleAttends(role)) items.push({ label: "Absen", href: "/absen", icon: Clock });
    items.push({ label: "Pengajuan", href: "/pengajuan", icon: FileText });
  }
  items.push({ label: "Profil", href: "/profil", icon: User });
  return items; // Notifikasi via bell di header (hemat slot bottom nav)
}

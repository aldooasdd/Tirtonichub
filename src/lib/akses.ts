// Hak akses menu per peran (brief "Hak Akses Peran Tirtonic Hub", 7 Des 2026).
// Matriks bawaan di kode; Owner bisa menimpa per peran / per orang lewat Admin → Hak Akses Peran (tabel AksesPeran/AksesUser).
// Hanya menu Channel yang diatur di sini; modul lain (HR, kas, Sales, Cabang, Studio, WMS) tetap pakai guard lama.
import type { RoleCode } from "./roles";

export type Level = "none" | "view" | "manage";
export const LEVEL_LABEL: Record<Level, string> = { none: "–", view: "Lihat", manage: "Kelola" };
const RANK: Record<Level, number> = { none: 0, view: 1, manage: 2 };
export const cukup = (punya: Level, perlu: Exclude<Level, "none">) => RANK[punya] >= RANK[perlu];

/** Peran di brief → role di sistem. Owner = Direksi + Admin (selalu Kelola semua). */
export const PERAN = [
  { key: "os", label: "Order Specialist", roles: ["ORDER_SPECIALIST"] },
  { key: "studio", label: "Tirtonic Studio", roles: ["MEDIA"] },
  { key: "stock", label: "HR/Stockroom", roles: ["STOCK_ROOM", "WMS", "HEAD_BRANCH"] },
  { key: "finance", label: "Finance", roles: ["FINANCE"] },
] as const satisfies readonly { key: string; label: string; roles: readonly RoleCode[] }[];
export type PeranKey = (typeof PERAN)[number]["key"];
export const OWNER: RoleCode[] = ["BOSS", "ADMIN"];

type M = { key: string; label: string; href: string; os: Level; studio: Level; stock: Level; finance: Level };
const n = "none", v = "view", m = "manage";
/** Urutan = urutan menu Tirtonic Channel di sidebar. */
export const MENU: M[] = [
  { key: "pesanan", label: "Kelola Pesanan", href: "/channel", os: m, studio: n, stock: v, finance: v },
  { key: "inbox", label: "Inbox", href: "/channel/inbox", os: m, studio: n, stock: n, finance: n },
  { key: "status-wa", label: "Status WA", href: "/channel/status-wa", os: m, studio: m, stock: n, finance: n },
  { key: "instagram", label: "Instagram", href: "/channel/instagram", os: n, studio: m, stock: n, finance: n },
  { key: "ulasan", label: "Ulasan Shopee", href: "/channel/ulasan", os: m, studio: v, stock: n, finance: n },
  { key: "retur", label: "Retur Shopee", href: "/channel/retur", os: m, studio: n, stock: v, finance: v },
  { key: "refund", label: "Refund Website", href: "/channel/refund", os: m, studio: n, stock: n, finance: m },
  { key: "pos", label: "Tirtonic POS", href: "/channel/pos", os: v, studio: n, stock: n, finance: v },
  { key: "pos-banner", label: "Banner Layar POS", href: "/channel/pos/banner", os: n, studio: m, stock: n, finance: n },
  { key: "produk", label: "Produk Master", href: "/channel/produk", os: m, studio: m, stock: m, finance: v },
  { key: "produk-accurate", label: "Produk Accurate", href: "/channel/produk/accurate", os: v, studio: v, stock: v, finance: v },
  { key: "modal-produk", label: "Modal Produk", href: "/channel/produk/modal", os: n, studio: n, stock: v, finance: m },
  { key: "cek-sku", label: "Cek SKU", href: "/channel/produk/cek-sku", os: m, studio: v, stock: m, finance: n },
  { key: "tag", label: "Pasangkan Tag", href: "/channel/produk/tag", os: m, studio: n, stock: m, finance: n },
  { key: "data-tag", label: "Data Tag", href: "/channel/produk/tag/data", os: m, studio: n, stock: m, finance: n },
  { key: "stok-gudang", label: "Stok Gudang", href: "/channel/produk-quantity", os: m, studio: n, stock: m, finance: v },
  { key: "gudang", label: "Gudang & Pengiriman", href: "/channel/gudang", os: m, studio: n, stock: m, finance: n },
  { key: "cek-transfer", label: "Cek Transfer", href: "/channel/cek-transfer", os: n, studio: n, stock: n, finance: m },
  { key: "saldo", label: "Saldo Shopee", href: "/channel/saldo-shopee", os: n, studio: n, stock: n, finance: m },
  { key: "iklan", label: "Iklan", href: "/channel/iklan", os: n, studio: m, stock: n, finance: v },
  { key: "artikel", label: "Penjualan Artikel", href: "/channel/artikel", os: n, studio: m, stock: n, finance: v },
  { key: "rekap", label: "Rekap Bulanan", href: "/channel/rekap", os: m, studio: n, stock: n, finance: n },
  { key: "afiliator", label: "Afiliator", href: "/admin/afiliator", os: n, studio: n, stock: n, finance: n },
  { key: "peran", label: "Hak Akses Peran", href: "/admin/peran", os: n, studio: n, stock: n, finance: n },
];
export type MenuKey = string;

/** Menu dari path (prefix terpanjang). Path /channel/* yang tak terdaftar → "lain" (hanya Owner). */
export function menuDariPath(path: string): string | null {
  let best: M | null = null;
  // "/channel" (Kelola Pesanan) hanya cocok persis, supaya halaman Channel baru otomatis hanya Owner.
  for (const x of MENU) if ((path === x.href || (x.href !== "/channel" && path.startsWith(x.href + "/"))) && (!best || x.href.length > best.href.length)) best = x;
  if (best) return best.key;
  return path.startsWith("/channel") ? "lain" : null;
}

export type Timpa = { peran: { role: string; menuKey: string; level: string }[]; user: { menuKey: string; level: string }[] };

/** Level akses per menu = gabungan (tertinggi) semua role yang dipegang + izin khusus orang itu. */
export function hitungAkses(roles: readonly string[], timpa: Timpa = { peran: [], user: [] }): Record<string, Level> {
  const out: Record<string, Level> = {};
  const owner = roles.some((r) => (OWNER as string[]).includes(r));
  const isLevel = (x: string): x is Level => x in RANK;
  for (const x of [...MENU, { key: "lain" } as M]) {
    let lv: Level = owner ? "manage" : "none";
    if (!owner && x.key !== "lain") {
      for (const p of PERAN) {
        if (!p.roles.some((r) => roles.includes(r))) continue;
        const t = timpa.peran.find((q) => q.role === p.key && q.menuKey === x.key);
        const l = t && isLevel(t.level) ? t.level : x[p.key];
        if (RANK[l] > RANK[lv]) lv = l;
      }
      const u = timpa.user.find((q) => q.menuKey === x.key);
      if (u && isLevel(u.level)) lv = u.level; // izin khusus orang (mis. Inbox untuk Zaki) menang
    }
    if (x.key === "peran" && !owner) lv = "none"; // pengaturan peran mutlak Owner
    out[x.key] = lv;
  }
  return out;
}

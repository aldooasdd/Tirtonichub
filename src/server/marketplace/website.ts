// Tirtonic.com (web toko sendiri) sebagai toko ketiga di Tirtonic Channel.
// Lewat API /api/hub di tirtonic.com; kunci = POINTS_API_SECRET (sama dengan integrasi Ace Points).
import type { MpItem, MpOrder } from "./shopee";
import type { InsightWeb } from "@/lib/media/artikel-insight";
import type { Purchase } from "@/lib/ga4";

const base = () => (process.env.TIRTONIC_WEB_URL || "https://www.tirtonic.com").replace(/\/$/, "");
const secret = () => process.env.POINTS_API_SECRET ?? "";
export const websiteReady = () => !!secret();
export const WEBSITE_SHOP = "tirtonic.com";

async function hub<T>(init: { query?: Record<string, string>; body?: unknown }): Promise<T> {
  const url = `${base()}/api/hub${init.query ? `?${new URLSearchParams(init.query)}` : ""}`;
  const res = await fetch(url, {
    method: init.body ? "POST" : "GET",
    headers: { "x-hub-secret": secret(), ...(init.body ? { "content-type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(`Tirtonic.com: ${j.error ?? res.status}`);
  return j;
}

// --- Ace Points (saldo resmi di tirtonic.com: earned + referral − terpakai) untuk kasir /pos ---
export const poinWeb = (phone: string) => hub<{ balance: number; tierLabel: string }>({ query: { type: "poin", phone } });
export const tukarPoinWeb = (phone: string, points: number, note: string, by: string) => hub<{ id: string }>({ body: { action: "tukarPoin", phone, points, note, by } });
export const batalTukarWeb = (id: string) => hub<{ ok: boolean }>({ body: { action: "batalTukar", id } });

// Status web → status gaya marketplace (tab Kelola Pesanan).
const ORDER_STATUS: Record<string, string> = { PAID: "AWAITING_SHIPMENT", SHIPPED: "IN_TRANSIT", DELIVERED: "COMPLETED", CANCELLED: "CANCELLED" };
const PRE_STATUS: Record<string, string> = { DP_PAID: "ON_HOLD", WAITING_LUNAS: "ON_HOLD", LUNAS: "AWAITING_SHIPMENT", SHIPPED: "IN_TRANSIT", CANCELLED: "CANCELLED" };

type WebOrder = {
  sn: string;
  kind: "order" | "preorder";
  status: string;
  buyer: string;
  phone: string;
  address: string;
  courier: string | null;
  resi: string | null;
  note: string | null;
  payment: string | null;
  channel?: string; // WEB | CHAT
  kupon?: string | null;
  salesRef?: string | null; // kode ref sales dari link ?ref= / isian checkout
  diskon?: number;
  total: number;
  ongkir?: number; // hanya kind "order"
  paidAt?: string | null;
  ga?: { clientId: string | null; sessionId: string | null; gclid?: string | null; email?: string | null; oppref?: string | null; obref?: string | null; ip?: string | null; ua?: string | null };
  items: { id?: string | null; name: string; qty: number; price: number; image: string | null }[];
  createdAt: string;
  updatedAt: string;
};

/** Data kabar grup online order untuk pesanan web (bukan chat) yang sudah lunas. */
export type GrupWeb = { sn: string; preorder: boolean; paidAt: string; items: string[]; foto: { name: string; qty: number; image: string | null }[]; total: number; kupon: string | null; diskon: number; payment: string | null; nama: string; phone: string; address: string; note: string | null };

export async function websiteOrders(from: Date): Promise<(MpOrder & { purchase?: Purchase; grup?: GrupWeb })[]> {
  const { orders } = await hub<{ orders: WebOrder[] }>({ query: { type: "orders", since: from.toISOString() } });
  return orders.map((o) => {
    const pickup = /^AMBIL DI TOKO/i.test(o.address);
    return {
      orderSn: o.sn,
      status: (o.kind === "preorder" ? PRE_STATUS : ORDER_STATUS)[o.status] ?? o.status,
      buyer: o.buyer,
      items: o.items.map((i) => ({ name: i.name, sku: null, qty: i.qty, price: i.price, image: i.image, id: i.id ?? null })),
      total: o.total,
      trackingNo: o.resi,
      recipient: o.buyer,
      phone: o.phone,
      address: o.address,
      courier: pickup ? "Ambil di toko" : o.courier,
      buyerNote: o.note,
      payment: o.payment,
      // order biasa yang lunas → purchase GA4 (pre-order belum: tak ada ID GA di pesanannya)
      purchase:
        o.kind === "order" && o.channel !== "CHAT" && o.paidAt && o.status !== "CANCELLED"
          ? {
              sn: o.sn,
              value: o.total - (o.ongkir ?? 0),
              shipping: o.ongkir ?? 0,
              paidAt: o.paidAt,
              clientId: o.ga?.clientId ?? null,
              sessionId: o.ga?.sessionId ?? null,
              gclid: o.ga?.gclid ?? null,
              email: o.ga?.email ?? null,
              phone: o.phone,
              oai: o.ga ? { oppref: o.ga.oppref, obref: o.ga.obref, ip: o.ga.ip, ua: o.ga.ua } : null,
              items: o.items.map((i) => ({ item_id: i.id || i.name, item_name: i.name, price: i.price, quantity: i.qty })),
            }
          : undefined,
      grup:
        o.channel !== "CHAT" && o.paidAt && o.status !== "CANCELLED"
          ? { sn: o.sn, preorder: o.kind === "preorder", paidAt: o.paidAt, items: o.items.map((i) => `${i.qty}x ${i.name}`), foto: o.items, total: o.total, kupon: o.kupon ?? null, diskon: o.diskon ?? 0, payment: o.payment, nama: o.buyer, phone: o.phone, address: o.address, note: o.note }
          : undefined,
      salesRef: o.salesRef ?? null,
      orderedAt: new Date(o.createdAt),
      updatedAt: new Date(o.updatedAt),
    };
  });
}

type WebProduct = {
  id: string;
  name: string;
  slug?: string | null;
  status: string;
  image: string | null;
  price: number;
  stock: number | null;
  ref?: string | null;
  pecahan?: boolean;
  variants: { id: string; label: string; price: number; stock: number; image: string | null }[];
};

/** id produk web → slug halaman /product/<slug> (link tanpa redirect supaya UTM tidak hilang). */
export async function websiteSlugs(): Promise<Map<string, string>> {
  const { products } = await hub<{ products: WebProduct[] }>({ query: { type: "products" } });
  return new Map(products.filter((p) => p.slug).map((p) => [p.id, p.slug!]));
}

export const UNLIMITED = 999; // ponytail: stok produk web "tak terbatas" (null) ditampilkan 999

export async function websiteItems(): Promise<(MpItem & { image: string | null; variant: string | null; active: boolean; induk: string | null })[]> {
  const { products } = await hub<{ products: WebProduct[] }>({ query: { type: "products" } });
  return products.flatMap((p) =>
    p.variants.length
      ? p.variants.map((v) => ({
          itemId: p.id,
          modelId: v.id,
          name: `${p.name} (${v.label})`,
          sku: null,
          price: v.price,
          stock: v.stock,
          warehouseId: null,
          image: v.image ?? p.image,
          variant: v.label || null,
          active: p.status === "READY",
          induk: p.pecahan ? p.ref ?? null : null,
        }))
      : [{ itemId: p.id, modelId: "", name: p.name, sku: null, price: p.price, stock: p.stock ?? UNLIMITED, warehouseId: null, image: p.image, variant: null, active: p.status === "READY", induk: p.pecahan ? p.ref ?? null : null }],
  );
}

export async function websiteUpdate(productId: string, variantId: string, change: { stock?: number; price?: number }): Promise<void> {
  await hub({ body: { action: "update", productId, variantId: variantId || undefined, ...change } });
}

export async function websiteRename(productId: string, name: string): Promise<void> {
  await hub({ body: { action: "update", productId, name } });
}

export async function websiteShip(sn: string, resi: string, kurir: string): Promise<void> {
  await hub({ body: { action: "ship", sn, resi, kurir } });
}

export type WebImportProduct = {
  ref: string;
  name: string;
  brand?: string | null;
  category?: string | null;
  description?: string | null;
  weightGram?: number | null;
  images?: string[];
  price?: number;
  stock?: number;
  variants?: { warna: string; ukuran?: string; price: number; stock: number; image?: string | null }[];
};

/** Buat / perbarui produk di tirtonic.com (upsert per `ref`). */
export async function websiteImport(product: WebImportProduct): Promise<{ created: boolean; skipped?: boolean }> {
  return hub<{ created: boolean; skipped?: boolean }>({ body: { action: "import", product } });
}

/** Buat / perbarui produk Pre-Order di tirtonic.com (upsert per `ref`). po=false → PO di web dinonaktifkan. */
export async function websiteImportPo(product: WebImportProduct & { po: boolean; daysToShip: number | null }): Promise<{ created: boolean }> {
  return hub<{ created: boolean }>({ body: { action: "importPo", product } });
}

/** Ref PO di tirtonic.com yang berasal dari hub (mis. "SHOPEE:<itemId>"). */
export async function websitePoRefs(): Promise<string[]> {
  return (await hub<{ refs: string[] }>({ query: { type: "po-refs" } })).refs;
}

/** Kirim berat produk (gram) ke tirtonic.com — hanya kolom berat yang diubah di web. */
export async function websiteWeights(weights: { ref: string; names: string[]; gram: number }[]): Promise<{ updated: number }> {
  return hub<{ updated: number }>({ body: { action: "weights", weights } });
}

// --- Produk web baru (form manual "Produk web baru") ---
export type WebFormKategori = {
  db: string;
  label: string;
  lab: string | null;
  atribut: { key: string; label: string; opsi: string[] }[];
  spek: { label: string; contoh: string }[];
  kriteria: string[];
};

/** Kategori + field filter shop tirtonic.com (opsi diambil dari data yang sudah ada di web). */
export async function websiteForm(): Promise<WebFormKategori[]> {
  return (await hub<{ kategori: WebFormKategori[] }>({ query: { type: "form" } })).kategori;
}

/** Upload 1 foto (base64 JPEG/PNG/WEBP, ≤3 MB) ke storage tirtonic.com → URL publik. */
export async function websiteUpload(foto: { nama: string; tipe: string; data: string }): Promise<string> {
  return (await hub<{ url: string }>({ body: { action: "upload", foto } })).url;
}

export type WebProdukBaru = {
  ref: string; // "HUB:<uuid>" — upsert, kirim ulang = update produk yang sama
  nama: string;
  kategori: string;
  brand?: string | null;
  harga: number;
  hargaDiskon?: number | null;
  stok?: number | null;
  berat?: number | null;
  deskripsi?: string | null;
  gambar: string[];
  ukuran?: string[];
  varianLabel?: string | null;
  variants?: { warna: string; ukuran?: string; harga: number; hargaDiskon?: number | null; stok: number }[];
  atribut?: Record<string, string[]>;
  spek?: Record<string, string>;
  nilai?: Record<string, number>;
  skor?: number | null;
};

/** Buat / perbarui produk manual di tirtonic.com. */
export async function websiteSimpan(produk: WebProdukBaru): Promise<{ id: string; slug: string | null; created: boolean }> {
  return hub<{ id: string; slug: string | null; created: boolean }>({ body: { action: "simpan", produk } });
}

// ---------- Kasir: ambil pre-order & raket stringing di toko ----------

export type WebAmbil = {
  orders?: { sn: string; nama: string; cabang: string; total: number; paidAt: string | null; produk: string }[]; // pesanan chat ambil di toko (lunas)
  preorders: { sn: string; nama: string; produk: string; qty: number; total: number; dp: number; kekurangan: number; status: string; tiba: boolean; lunasUrl: string | null; estimasi: string | null }[];
  stringing: { id: string; kode: string; nama: string | null; raket: string | null; senar: string | null; tension: string | null; stringer: string | null; harga: number | null; status: string; cabang: string; createdAt: string; finishedAt: string | null }[];
};

export const webAmbil = (phone: string) => hub<WebAmbil>({ query: { type: "ambil", phone } });
export const webSerahkan = (kind: "preorder" | "stringing" | "order", ref: string) =>
  hub<{ ok: boolean }>({ body: { action: "ambil", kind, ...(kind === "stringing" ? { id: ref } : { sn: ref }) } });

// ---------- Pesanan dari chat (Inbox → link tirtonic.com/o/{kode}) ----------

export type WebChatOrder = {
  kode: string; invoice: string; status: string; statusCek: string | null; catatanCek: string | null;
  nama: string; telepon: string; hubThread: string | null; alamat: string; kurir: string; resi: string | null;
  subtotal: number; ongkir: number; kodeUnik: number; total: number;
  createdAt: string; expiresAt: string | null; paidAt: string | null; shippedAt: string | null; deliveredAt: string | null;
  ingat: ("ingat6" | "ingat20" | "kedaluwarsa")[]; bukti: string | null; url: string | null;
  items?: { nama: string; varian: string | null; qty: number; gambar?: string | null; productId?: string | null; variantId?: string | null }[]; // web lama belum kirim
};
/** Raket selesai disenar per cabang pada tanggal WIB + tarikan standar (main + cross + knot) — sinkron counter mesin senar. */
export type WebStringingCabang = { cabang: string; slug: string; raket: number; tarikanStandar: number; tanpaData: number };
export const webStringingHarian = async (tanggal: string) => (await hub<{ cabang: WebStringingCabang[] }>({ query: { type: "stringing-harian", tanggal } })).cabang;
export const webPembeli = async () => (await hub<{ pembeli: { phone: string | null; email: string | null; nama: string | null; kota: string | null }[] }>({ query: { type: "pembeli" } })).pembeli;
export const webChatOrders = async () => (await hub<{ orders: WebChatOrder[] }>({ query: { type: "chat-orders" } })).orders;
export const webBuatChat = (chat: { nama: string; telepon: string; hubThread: string | null; catatan: string | null; items: { productId: string; variantId: string | null; qty: number; catatanSenar?: string | null; harga?: number }[] }) =>
  hub<{ ok: true; kode: string; invoice: string; url: string; subtotal: number }>({ body: { action: "chatOrder", chat } });
export const webSetujuiTransfer = (kode: string, metode: string) => hub<{ ok: boolean }>({ body: { action: "setujuiTransfer", kode, metode } });
export const webTolakTransfer = (kode: string, alasan: string) => hub<{ ok: boolean }>({ body: { action: "tolakTransfer", kode, alasan } });
export const webDelivered = (sn: string) => hub<{ ok: boolean }>({ body: { action: "delivered", sn } });

/** Insight Artikel (Media): ringkasan pelacak artikel tirtonic.com `hari` terakhir. Bentuk data: src/lib/media/artikel-insight.ts. */
export function websiteArtikelInsight(hari: number): Promise<InsightWeb> {
  return hub<InsightWeb>({ query: { type: "artikel-insight", days: String(hari) } });
}

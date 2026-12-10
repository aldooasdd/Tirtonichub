// Produk Master: gabung produk bernama sama dari Shopee, Tokopedia & Tirtonic.com jadi satu.
// Hanya tampilan — harga & stok tetap per marketplace (tidak ada sinkron lintas toko).
import { prisma } from "@/server/db";
import { DEMO } from "./sync";

type ItemRow = Awaited<ReturnType<typeof prisma.marketplaceItem.findMany>>[number];
type DetailRow = Awaited<ReturnType<typeof prisma.marketplaceProduct.findMany>>[number];

/** Kunci pencocokan nama: huruf kecil, hanya huruf/angka, spasi tunggal. */
export const productKey = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Nama produk tanpa label varian ("Nama - Merah" / "Nama (SKU)"). */
function baseTitle(vs: ItemRow[]): string {
  const strip = (it: ItemRow) => {
    if (it.variant && it.name.endsWith(` - ${it.variant}`)) return it.name.slice(0, -(it.variant.length + 3));
    return it.name.replace(/\s*\([^)]*\)$/, "");
  };
  if (vs.length > 1 && vs[0].platform === "SHOPEE" && !vs[0].variant) {
    // Shopee lama (tanpa field varian): ambil awalan bersama "Nama - …".
    let p = vs[0].name;
    for (const v of vs) while (!v.name.startsWith(p)) p = p.slice(0, -1);
    p = p.replace(/[\s\-–(/]+$/, "");
    if (p.length >= 8) return p;
  }
  return strip(vs[0]);
}

export type Listing = {
  platform: string;
  itemId: string;
  demo: boolean;
  title: string;
  stock: number;
  minPrice: number;
  maxPrice: number;
  variants: number;
  noSku: number; // varian tanpa SKU (data contoh tidak dihitung)
  active: boolean;
  status: string | null; // status produk Tokopedia (detail)
  ids: string[]; // "PLATFORM:itemId" semua produk di listing ini (raket pecahan web = banyak produk web, 1 listing)
};

export type ProductGroup = {
  key: string;
  title: string;
  image: string | null;
  category: string | null;
  brand: string | null;
  listings: Listing[];
  skus: string;
  dibuat: number; // ms; tanggal produk dibuat di toko (Tokopedia), selain itu pertama kali tersinkron
};

// cuid v1: 8 karakter setelah "c" = waktu dibuat (base36 ms). ponytail: cukup untuk urutan kasar produk tanpa createdAtMp.
const waktuId = (id: string) => parseInt(id.slice(1, 9), 36) || 0;

const ORDER: Record<string, number> = { TOKOPEDIA: 0, SHOPEE: 1, WEBSITE: 2 };

/** trash=true → hanya produk di Sampah. */
export async function loadProductGroups(trash = false): Promise<ProductGroup[]> {
  const [items, details] = await Promise.all([
    prisma.marketplaceItem.findMany({ where: trash ? { deletedAt: { not: null }, purgedAt: null } : { deletedAt: null }, orderBy: { name: "asc" } }),
    prisma.marketplaceProduct.findMany(),
  ]);
  const det = new Map<string, DetailRow>(details.map((d) => [`${d.platform}:${d.productId}`, d]));

  const byProduct = new Map<string, ItemRow[]>();
  for (const it of items) {
    const k = `${it.platform}:${it.itemId}`;
    (byProduct.get(k) ?? byProduct.set(k, []).get(k)!).push(it);
  }

  const groups = new Map<string, ProductGroup>();
  const gkOf = new Map<string, string>(); // "PLATFORM:itemId" → kunci grup
  const pecahanListing = new Map<string, Listing>(); // "grup|induk" → listing tirtonic.com gabungan
  // Raket pecahan web (induk) diproses terakhir → nempel ke grup produk asalnya, judul grup tetap nama asal.
  const urut = [...byProduct].sort(([, a], [, b]) => Number(!!a[0].induk) - Number(!!b[0].induk));
  for (const [k, vs] of urut) {
    const d = det.get(k);
    const title = vs.find((v) => v.localName)?.localName ?? d?.title ?? baseTitle(vs);
    const prices = vs.map((v) => v.price);
    const listing: Listing = {
      platform: vs[0].platform,
      itemId: vs[0].itemId,
      demo: vs[0].shopId === DEMO,
      title,
      stock: vs.reduce((n, v) => n + v.stock, 0),
      minPrice: Math.min(...prices),
      maxPrice: Math.max(...prices),
      variants: vs.length,
      noSku: vs.filter((v) => v.shopId !== DEMO && !(v.localSku ?? v.sku ?? "").trim()).length,
      active: d ? d.status === "ACTIVATE" : vs.some((v) => v.skuStatus !== "DEACTIVATED"),
      status: d?.status ?? null,
      ids: [k],
    };
    // Raket pecahan web: nempel ke grup produk asal (atau sesama pecahan induk yang sama) dan digabung jadi 1 listing tirtonic.com.
    const induk = vs[0].induk;
    const gk = (induk && (gkOf.get(induk) ?? `induk:${induk}`)) || productKey(title) || k;
    gkOf.set(k, gk);
    const g = groups.get(gk);
    const satu = induk ? pecahanListing.get(`${gk}|${induk}`) : undefined;
    if (g && satu) {
      satu.stock += listing.stock;
      satu.minPrice = Math.min(satu.minPrice, listing.minPrice);
      satu.maxPrice = Math.max(satu.maxPrice, listing.maxPrice);
      satu.variants += listing.variants;
      satu.noSku += listing.noSku;
      satu.active ||= listing.active;
      satu.ids.push(k);
      g.skus += " " + vs.map((v) => v.localSku ?? v.sku ?? "").join(" ");
      continue;
    }
    if (induk) pecahanListing.set(`${gk}|${induk}`, listing);
    const image = ((d?.images as string[] | undefined) ?? [])[0] ?? vs.find((v) => v.image)?.image ?? null;
    const dibuat = d?.createdAtMp?.getTime() ?? Math.min(...vs.map((v) => waktuId(v.id)));
    if (!g) {
      groups.set(gk, {
        key: gk,
        title,
        image,
        category: d?.category?.split(" › ").pop() ?? null,
        brand: d?.brand ?? null,
        listings: [listing],
        skus: vs.map((v) => v.localSku ?? v.sku ?? "").join(" "),
        dibuat,
      });
    } else {
      g.listings.push(listing);
      g.image ??= image;
      g.category ??= d?.category?.split(" › ").pop() ?? null;
      g.brand ??= d?.brand ?? null;
      g.skus += " " + vs.map((v) => v.localSku ?? v.sku ?? "").join(" ");
      g.dibuat = Math.min(g.dibuat, dibuat);
    }
  }
  for (const g of groups.values()) g.listings.sort((a, b) => (ORDER[a.platform] ?? 9) - (ORDER[b.platform] ?? 9));
  return [...groups.values()];
}

/** Grup yang memuat produk (platform, itemId) ini. */
export async function loadProductGroupOf(platform: string, itemId: string, trash = false): Promise<ProductGroup | null> {
  return (await loadProductGroups(trash)).find((g) => g.listings.some((l) => l.platform === platform && l.itemId === itemId)) ?? null;
}

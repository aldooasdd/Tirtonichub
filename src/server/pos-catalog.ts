// Katalog barang ber-SKU + stok per cabang (gudang marketplace → cabang). Dipakai kasir /pos & Stok Gudang.
import { prisma } from "@/server/db";

/** sumber harga: ACCURATE = harga toko resmi; WEBSITE/TOKOPEDIA/SHOPEE = belum ada di Accurate (cadangan); JASA = tetap. */
export type SumberHarga = "ACCURATE" | "WEBSITE" | "TOKOPEDIA" | "SHOPEE" | "JASA";
export type PosProduct = { sku: string; name: string; price: number; stock: number; sumber?: SumberHarga };

// Harga toko: pakai listing Tirtonic.com dulu, lalu Tokopedia, Shopee.
const RANK: Record<string, number> = { WEBSITE: 0, TOKOPEDIA: 1, SHOPEE: 2 };
type Item = { platform: string; itemId?: string; modelId?: string; name: string; localName: string | null; variant: string | null; sku: string | null; localSku: string | null; price: number; stock: number };

/** Barang Tokopedia tanpa SKU tetap bisa dijual di kasir: SKU sementara "TT-<id varian/produk>" (dicari lewat ketik nama).
 *  ponytail: Shopee tanpa SKU tidak ikut (stok cabang dari gudang Tokopedia); isi SKU asli di Produk Master tetap disarankan. */
export const SKU_SEMENTARA = "TT-";
export const skuDari = (it: Pick<Item, "platform" | "itemId" | "modelId" | "sku" | "localSku">) =>
  it.localSku || it.sku || (it.platform === "TOKOPEDIA" && (it.modelId || it.itemId) ? SKU_SEMENTARA + (it.modelId || it.itemId) : "");
/** Filter Prisma MarketplaceItem untuk 1 SKU (termasuk SKU sementara). */
export const cocokSku = (c: string) => [
  { localSku: { equals: c, mode: "insensitive" as const } },
  { localSku: null, sku: { equals: c, mode: "insensitive" as const } },
  ...(c.toUpperCase().startsWith(SKU_SEMENTARA) && c.length > SKU_SEMENTARA.length
    ? [{ platform: "TOKOPEDIA", modelId: c.slice(SKU_SEMENTARA.length) }, { platform: "TOKOPEDIA", modelId: "", itemId: c.slice(SKU_SEMENTARA.length) }]
    : []),
];
/** Jasa toko (tanpa stok, tanpa HPP; jurnal ke pendapatan jasa lewat kategori "Jasa" dari nama). Ubah harga di sini.
 *  ponytail: daftar tetap di kode; pindah ke tabel kalau jasa sering berubah. */
export const JASA: (PosProduct & { sumber: "JASA" })[] = [
  { sku: "JASA-STENCIL", name: "Jasa Stencil Raket", price: 20000, stock: 0, sumber: "JASA" },
  { sku: "JASA-STRING-2K", name: "Jasa Stringing 2 Knots", price: 35000, stock: 0, sumber: "JASA" },
  { sku: "JASA-STRING-2K-BSS", name: "Jasa Stringing 2 Knots (Bawa Senar Sendiri)", price: 50000, stock: 0, sumber: "JASA" },
  { sku: "JASA-STRING-4K", name: "Jasa Stringing 4 Knots", price: 35000, stock: 0, sumber: "JASA" },
  { sku: "JASA-STRING-4K-BSS", name: "Jasa Stringing 4 Knots (Bawa Senar Sendiri)", price: 50000, stock: 0, sumber: "JASA" },
];
export const jasaDari = (sku: string) => JASA.find((j) => j.sku.toLowerCase() === sku.trim().toLowerCase()) ?? null;

export const toProduct = (it: Item): PosProduct => ({
  sku: skuDari(it),
  name: it.localName ? `${it.localName}${it.variant ? ` - ${it.variant}` : ""}` : it.name,
  price: it.price,
  stock: it.stock,
  sumber: (["WEBSITE", "TOKOPEDIA", "SHOPEE"].includes(it.platform) ? it.platform : "SHOPEE") as SumberHarga,
});
/** Harga kasir HANYA dari Accurate (21 Des 2026). Tak ada harga Accurate → price 0 (tak bisa dijual sampai diisi). */
export const pakaiHargaToko = <P extends PosProduct>(p: P, harga: Record<string, number> | undefined): P => {
  const h = harga?.[p.sku.trim().toLowerCase()];
  return h ? { ...p, price: h, sumber: "ACCURATE" } : { ...p, price: 0 };
};
/** Barang Accurate (sinkron API, tanpa yang dihapus) → SKU = barcode, atau Kode Barang bila tanpa barcode.
 *  Harga: harga toko (isian kasir / Produk Master) dulu, lalu harga Accurate. skus = cari SKU tertentu saja. */
export async function barangAccurate(skus?: string[]) {
  const [{ idDihapus }, { hargaToko }] = await Promise.all([import("@/server/produk-accurate"), import("@/server/pos-harga")]);
  const same = (v: string) => ({ equals: v.trim(), mode: "insensitive" as const });
  const [rows, toko] = await Promise.all([
    prisma.produkAccurate.findMany({
      where: { aktif: true, id: { notIn: await idDihapus() }, ...(skus ? { OR: skus.flatMap((v) => [{ upc: same(v) }, { upc: null, no: same(v) }]) } : {}) },
      select: { id: true, no: true, upc: true, name: true, harga: true, fotoKey: true, stok: true },
    }),
    hargaToko().catch(() => null),
  ]);
  const m = new Map<string, PosProduct & { img: string | null; stok: Record<string, number>; accId: number }>();
  for (const r of rows) {
    const sku = (r.upc ?? r.no).trim();
    if (!sku || m.has(sku.toLowerCase())) continue;
    const stok = (r.stok ?? {}) as Record<string, number>;
    m.set(sku.toLowerCase(), { sku, name: r.name, price: toko?.harga[sku.toLowerCase()] || r.harga || 0, stock: Object.values(stok).reduce((n, x) => n + x, 0), sumber: "ACCURATE", img: r.fotoKey ? `/api/file?key=${encodeURIComponent(r.fotoKey)}` : null, stok, accId: r.id });
  }
  return m;
}

export const best = <T extends Item>(items: T[]): T => [...items].sort((a, b) => (RANK[a.platform] ?? 9) - (RANK[b.platform] ?? 9))[0];

/** Katalog kasir: barang ber-SKU dari Produk Master (sementara, sampai SKU lengkap). Dimuat sekali,
 *  dicari & dicocokkan SKU di perangkat. `stocks` = stok tiap gudang/cabang → semua kasir lihat stok cabang lain. */
export type PosCatalogItem = PosProduct & { key: string; variant: string | null; img: string | null; stocks: { label: string; stock: number; mine: boolean; branchId: string | null }[] };
export type PosCatalog = { items: PosCatalogItem[]; branchStock: boolean };

type Wh = { id: string; stock: number };
let whNames: { at: number; map: Map<string, string> } | null = null;
// ponytail: nama gudang dari API marketplace, cache 10 menit di memori server.
async function warehouseNames() {
  if (whNames && Date.now() - whNames.at < 600_000) return whNames.map;
  const { loadWarehouses } = await import("@/server/pos-warehouses");
  const map = new Map((await loadWarehouses()).map((w) => [w.key, w.name]));
  whNames = { at: Date.now(), map };
  return map;
}

export type Toko = { id: string; label: string; keys: string[] };
/** Cabang toko (tanpa office) + gudangnya: pemetaan Tirtonic POS. Cabang yang belum dipetakan di satu platform
 *  → gudang bernama cabang itu ("TIRTONIC Warehouse Solo"), asal hanya cocok ke satu cabang. */
export async function tokoGudang(): Promise<Toko[]> {
  const [branches, names] = await Promise.all([
    prisma.branch.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, warehouseIds: true } }),
    warehouseNames().catch(() => new Map<string, string>()),
  ]);
  const toko = branches.filter((b) => !/office/i.test(b.name)).map((b) => ({ id: b.id, label: b.name.split(/\s+/).pop() ?? b.name, keys: [...b.warehouseIds] }));
  const mapped = new Set(branches.flatMap((b) => b.warehouseIds));
  const plat = (k: string) => k.slice(0, k.indexOf(":"));
  const sudah = new Set(toko.flatMap((t) => t.keys.map((k) => `${t.id}|${plat(k)}`)));
  for (const [key, name] of names) {
    if (mapped.has(key)) continue;
    const kata = name.toLowerCase().split(/[^a-z0-9]+/);
    const cocok = toko.filter((t) => kata.includes(t.label.toLowerCase()));
    if (cocok.length === 1 && !sudah.has(`${cocok[0].id}|${plat(key)}`)) cocok[0].keys.push(key);
  }
  return toko;
}

/** branchId = cabang mesin kasir (stok "mine"); null = tanpa cabang (dashboard). toko = pemetaan gudang dari tokoGudang (menimpa pemetaan POS). */
export async function buildCatalog(branchId: string | null, toko: Toko[] = [], opt: { pakaiHub?: boolean } = {}): Promise<PosCatalog> {
  const { hubMulai, stokHub } = await import("@/server/stok-hub");
  const hub = opt.pakaiHub !== false && (await hubMulai()) ? await stokHub() : null;
  const [items, details, branches, names, toko2] = await Promise.all([
    prisma.marketplaceItem.findMany({
      where: { deletedAt: null, OR: [{ localSku: { not: null } }, { sku: { not: null } }, { platform: "TOKOPEDIA" }] },
      select: { platform: true, itemId: true, modelId: true, name: true, localName: true, variant: true, sku: true, localSku: true, price: true, stock: true, image: true, whStock: true },
    }),
    prisma.marketplaceProduct.findMany({ select: { platform: true, productId: true, images: true } }),
    prisma.branch.findMany({ select: { id: true, name: true, warehouseIds: true } }),
    warehouseNames().catch(() => new Map<string, string>()),
    import("@/server/pos-harga").then((m) => m.hargaToko()).catch(() => null),
  ]);
  // Gudang → nama cabang pemiliknya (atau nama gudang bila belum dipetakan).
  const owner = new Map<string, { label: string; mine: boolean; branchId: string | null }>();
  for (const b of branches)
    for (const k of b.warehouseIds) owner.set(k, { label: b.name.split(/\s+/).pop() ?? b.name, mine: b.id === branchId, branchId: b.id });
  for (const t of toko) for (const k of t.keys) owner.set(k, { label: t.label, mine: t.id === branchId, branchId: t.id });
  const cover = new Map(details.map((d) => [`${d.platform}:${d.productId}`, ((d.images as string[] | null) ?? [])[0] ?? null]));

  // Satu barang = SKU sama di semua marketplace.
  const groups = new Map<string, (typeof items)[number][]>();
  for (const it of items) {
    const k = toProduct(it).sku.trim().toLowerCase();
    if (k) (groups.get(k) ?? groups.set(k, []).get(k)!).push(it);
  }

  const list: PosCatalogItem[] = [];
  for (const [key, v] of groups) {
    // Gudang sama tercatat di 2 marketplace (stok cerminan) → pakai satu: Tokopedia dulu.
    const src = v.find((x) => x.platform === "TOKOPEDIA" && (x.whStock as Wh[] | null)?.length) ?? v.find((x) => (x.whStock as Wh[] | null)?.length);
    const per = new Map<string, { label: string; stock: number; mine: boolean; branchId: string | null }>();
    for (const w of (src?.whStock as Wh[] | undefined) ?? []) {
      const k = `${src!.platform}:${w.id}`;
      const o = owner.get(k) ?? { label: names.get(k) ?? (w.id ? `Gudang ${w.id.slice(-4)}` : "Gudang utama"), mine: false, branchId: null };
      const cur = per.get(o.label) ?? { ...o, stock: 0 };
      cur.stock += w.stock;
      per.set(o.label, cur);
    }
    // Stok Hub aktif: stok per cabang toko dari tabel StokCabang (bukan gudang marketplace).
    if (hub) {
      per.clear();
      const h = hub.get(key);
      for (const b of branches.filter((x) => !/office/i.test(x.name)))
        per.set(b.id, { label: b.name.split(/\s+/).pop() ?? b.name, stock: h?.get(b.id) ?? 0, mine: b.id === branchId, branchId: b.id });
    }
    const stocks = [...per.values()].sort((a, c) => Number(c.mine) - Number(a.mine) || a.label.localeCompare(c.label));
    const top = best(v);
    const mine = stocks.find((x) => x.mine);
    list.push({
      ...pakaiHargaToko(toProduct(top), toko2?.harga),
      key,
      stock: mine ? mine.stock : stocks.length ? stocks.reduce((n, x) => n + x.stock, 0) : top.stock,
      variant: top.variant,
      img: v.find((x) => x.image)?.image ?? cover.get(`${top.platform}:${top.itemId}`) ?? null,
      stocks,
    });
  }
  for (const j of JASA) list.push({ ...j, key: j.sku.toLowerCase(), variant: null, img: null, stocks: [] });
  list.sort((a, c) => a.name.localeCompare(c.name));
  return { items: list, branchStock: owner.size > 0 && [...owner.values()].some((o) => o.mine) };
}

/** Katalog kasir = HANYA Produk Accurate (user 26 Des 2026: listing marketplace bikin bingung) + jasa.
 *  SKU = barcode Accurate (atau Kode Barang), nama/harga/foto Accurate. Stok: max(stok Hub cabang, stok gudang Accurate cabang). */
export async function katalogAccurate(branchId: string): Promise<PosCatalog> {
  const { hubMulai, stokHub } = await import("@/server/stok-hub");
  const [acc, branches, hub] = await Promise.all([
    barangAccurate(),
    prisma.branch.findMany({ where: { NOT: { name: { contains: "office", mode: "insensitive" } } }, select: { id: true, name: true } }),
    hubMulai().then((m) => (m ? stokHub() : null)),
  ]);
  const toko = branches.map((b) => ({ id: b.id, label: b.name.split(/\s+/).pop() ?? b.name }));
  const list: PosCatalogItem[] = [];
  // Produk terbaru paling atas: id item Accurate makin besar = makin baru dibuat. Jasa di akhir.
  for (const [key, a] of [...acc].sort((x, y) => y[1].accId - x[1].accId)) {
    if (jasaDari(key)) continue;
    const h = hub?.get(key);
    const stocks = toko
      // Stok kasir = yang terbesar antara stok Hub cabang dan stok gudang Accurate cabang (user 2 Jan 2027: "pos bisa ngambil stok dari wms").
      // ponytail: Hub tak pernah minus, jadi jual dari stok Accurate aman; selisih dibereskan lewat opname.
      .map((t) => ({ label: t.label, stock: Math.max(h?.get(t.id) ?? 0, Object.entries(a.stok).find(([g]) => g.toLowerCase().includes(t.label.toLowerCase()))?.[1] ?? 0), mine: t.id === branchId, branchId: t.id }))
      .sort((x, y) => Number(y.mine) - Number(x.mine) || x.label.localeCompare(y.label));
    list.push({ sku: a.sku, name: a.name, price: a.price, sumber: "ACCURATE", key, stock: stocks.find((x) => x.mine)?.stock ?? 0, variant: null, img: a.img, stocks });
  }
  for (const j of JASA) list.push({ ...j, key: j.sku.toLowerCase(), variant: null, img: null, stocks: [] });
  return { items: list, branchStock: true };
}

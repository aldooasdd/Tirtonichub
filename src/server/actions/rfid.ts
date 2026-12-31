"use server";

import { stokKeAccurate } from "@/server/produk-accurate";

// Pasangkan Tag (Tirtonic Channel): scan barcode SKU → muncul baris sebanyak stok → sapu stiker, baris terisi → Simpan. Reader HC-YK947 mode keyboard: tiap tag = kode + Enter.
import { AMBANG_CARI, kataCari, namaAccGrup, namaAccUpc, skorCari } from "@/lib/accurate-nama";
import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireAuth, requireGudang } from "@/server/auth/rbac";
import { requireSalahSatu } from "@/server/auth/akses";

const BACA = ["tag", "data-tag", "stok-gudang", "cek-sku", "gudang"];
const baca = () => requireSalahSatu(BACA, "view");
import { can } from "@/server/auth/permissions";
import { catatGerak } from "@/server/stok-gerak";
import { buildCatalog, tokoGudang } from "@/server/pos-catalog";
import { productKey } from "@/server/marketplace/product-groups";
import type { Result } from "@/server/pos-stock";
import { freeSku, pindahSku } from "@/server/sku-unique";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";

export type SkuInfo = {
  sku: string; name: string | null; acc: string | null /* nama barang di Accurate (UPC = SKU) */; variant: string | null; image: string | null;
  tagList: Tag[]; stock: number | null; stocks: { label: string; stock: number; branchId: string | null }[];
  cabang: { id: string; label: string; stock: number | null; bisa: boolean }[]; // bisa = punya gudang marketplace, stoknya bisa diubah
};
export type Tag = { epc: string; branchId: string | null };
export type BatchRes = { tagList: Tag[]; other: { epc: string; name: string }[] }; // name = nama barang pemilik tag

const clean = (list: string[]) => [...new Set(list.map((e) => e.trim().toUpperCase()).filter(Boolean))];

const same = (sku: string) => ({ equals: sku, mode: "insensitive" as const });
const tagsOf = (sku: string): Promise<Tag[]> => prisma.rfidTag.findMany({ where: { sku: same(sku) }, orderBy: { createdAt: "asc" }, select: { epc: true, branchId: true } });

/** Nama barang (+ varian) per SKU (huruf kecil), untuk pemberitahuan. SKU tak terdaftar tidak ada di hasil. */
async function namaSku(skus: string[]) {
  const list = [...new Set(skus.map((s) => s.toLowerCase()))];
  const out = new Map<string, string>();
  if (!list.length) return out;
  const items = await prisma.marketplaceItem.findMany({
    where: { deletedAt: null, shopId: { not: "demo" }, OR: list.flatMap((s) => [{ localSku: same(s) }, { localSku: null, sku: same(s) }]) },
    select: { name: true, localName: true, variant: true, sku: true, localSku: true },
    orderBy: { name: "asc" },
  });
  for (const i of items) {
    const k = skuOf(i).toLowerCase();
    const n = i.localName ?? i.name;
    if (!out.has(k)) out.set(k, i.variant && !n.includes(i.variant) ? `${n} · ${i.variant}` : n);
  }
  const sisa = list.filter((k) => !out.has(k));
  if (sisa.length) {
    const acc = await prisma.produkAccurate.findMany({ where: { aktif: true, OR: sisa.flatMap((k) => [{ upc: same(k) }, { upc: null, no: same(k) }]) }, select: { no: true, upc: true, name: true } });
    for (const a of acc) out.set((a.upc ?? a.no).toLowerCase(), a.name);
  }
  return out;
}
/** Produk Accurate (sinkron API) per barcode huruf kecil → nama + foto. Kosong sebelum sinkron pertama → pakai snapshot JSON. */
async function accPerUpc(): Promise<Map<string, { name: string; foto: string | null }>> {
  const { idDihapus } = await import("@/server/produk-accurate");
  const rows = await prisma.produkAccurate.findMany({ where: { aktif: true, upc: { not: null }, id: { notIn: await idDihapus() } }, select: { upc: true, name: true, fotoKey: true } });
  return new Map(rows.map((r) => [r.upc!.toLowerCase(), { name: r.name, foto: r.fotoKey ? `/api/file?key=${encodeURIComponent(r.fotoKey)}` : null }]));
}
const label = (nama: Map<string, string>, sku: string) => nama.get(sku.trim().toLowerCase()) ?? `SKU ${sku} (tidak ada di Produk Master)`;

/** Barang + stok sistem (per cabang, sama seperti Stok Gudang) + tag yang sudah terpasang. */
export async function lookupSku(raw: string): Promise<SkuInfo> {
  await baca();
  const sku = raw.trim();
  const toko = await tokoGudang();
  // ponytail: muat katalog penuh per scan barcode (sekali per barang); cache kalau terasa lambat.
  const [cat, tagList, acc] = await Promise.all([
    buildCatalog(null, toko),
    tagsOf(sku),
    // Barcode Accurate, atau Kode Barang bila barang Accurate tanpa barcode.
    prisma.produkAccurate.findFirst({ where: { aktif: true, OR: [{ upc: same(sku) }, { upc: null, no: same(sku) }] }, select: { name: true, fotoKey: true, stok: true } }),
  ]);
  const it = cat.items.find((x) => x.key === sku.toLowerCase());
  if (!it && acc) {
    // Barang hanya ada di Accurate (belum di marketplace/web): nama + foto + stok per gudang Accurate ("Gudang Jogja" → cabang Jogja).
    const stok = acc.stok as Record<string, number>;
    const per = (label: string) => Object.entries(stok).find(([g]) => g.toLowerCase().includes(label.toLowerCase()))?.[1] ?? 0;
    return {
      sku,
      name: acc.name,
      acc: acc.name,
      variant: null,
      image: acc.fotoKey ? `/api/file?key=${encodeURIComponent(acc.fotoKey)}` : null,
      tagList,
      stock: toko.reduce((n, t) => n + per(t.label), 0),
      stocks: toko.map((t) => ({ label: t.label, stock: per(t.label), branchId: t.id })),
      cabang: toko.map((t) => ({ id: t.id, label: t.label, stock: per(t.label), bisa: true })),
    };
  }
  return {
    sku: it?.sku ?? sku,
    name: it?.name ?? null,
    acc: acc?.name ?? namaAccUpc(sku),
    variant: it?.variant ?? null,
    image: (acc?.fotoKey ? `/api/file?key=${encodeURIComponent(acc.fotoKey)}` : null) ?? it?.img ?? null, // foto Accurate dulu: foto marketplace sering beda warna
    tagList,
    stock: it ? it.stock : null,
    stocks: it?.stocks.map((s) => ({ label: s.label, stock: s.stock, branchId: s.branchId })) ?? [],
    cabang: toko.map((t) => ({ id: t.id, label: t.label, stock: it?.stocks.length ? (it.stocks.find((s) => s.branchId === t.id)?.stock ?? 0) : null, bisa: t.keys.length > 0 })),
  };
}

/** Pasang banyak tag sekaligus ke 1 SKU di 1 cabang. Tag milik SKU/cabang lain tidak dipindah kecuali move=true; tag SKU ini yang belum ada cabang langsung diisi. */
// Password cabang di Pasangkan Tag (permintaan 31 Des): tag hanya bisa masuk ke cabang pemilik password.
// ponytail: password tetap di kode; pindah ke pengaturan Owner kalau perlu diganti berkala.
const PIN_CABANG: Record<string, RegExp> = { jogja123: /jogja|yogya/i, solo123: /solo/i, semarang123: /semarang/i };
async function cabangDariPin(pin: string) {
  const re = PIN_CABANG[pin.trim().toLowerCase()];
  if (!re) return null;
  return (await prisma.branch.findMany({ select: { id: true, name: true } })).find((b) => re.test(b.name)) ?? null;
}

/** Buka Pasangkan Tag untuk satu cabang dengan password cabang. */
export async function bukaCabangTag(pin: string): Promise<{ ok: true; id: string; label: string } | { ok: false; message: string }> {
  const ctx = await requireAuth();
  if (!ctx.allRoles.some((r) => can.manageProduk(r) || can.manageWms(r))) return { ok: false, message: "Tidak punya akses." };
  const b = await cabangDariPin(pin);
  return b ? { ok: true, id: b.id, label: b.name.split(/\s+/).pop() ?? b.name } : { ok: false, message: "Password cabang salah." };
}

export async function pairTags(epcs: string[], rawSku: string, branchId: string, move = false, pin = ""): Promise<BatchRes> {
  const ctx = await requireAuth(); // Pasangkan Tag (Channel/WMS) + Draft produk (QC Stock Room)
  if (!ctx.allRoles.some((r) => can.manageProduk(r) || can.manageWms(r))) throw new Error("Tidak punya akses.");
  const sku = rawSku.trim();
  const list = clean(epcs);
  const toko = await prisma.branch.findMany({ select: { id: true, name: true } });
  if (!toko.some((b) => b.id === branchId)) throw new Error("Cabang tidak ditemukan.");
  if ((await cabangDariPin(pin))?.id !== branchId) throw new Error("Password cabang salah atau bukan untuk cabang ini.");
  const cur = await prisma.rfidTag.findMany({ where: { epc: { in: list } } });
  const owner = new Map(cur.map((t) => [t.epc, t]));
  const skuIni = (t: { sku: string }) => t.sku.toLowerCase() === sku.toLowerCase();
  const pas = (t: { sku: string; branchId: string | null }) => skuIni(t) && t.branchId === branchId;
  const bebas = (t: { sku: string; branchId: string | null }) => skuIni(t) && !t.branchId;
  const added = list.filter((e) => {
    const t = owner.get(e);
    return !t || (!pas(t) && (move || bebas(t)));
  });
  const lain = move ? [] : cur.filter((t) => !pas(t) && !bebas(t));
  const nama = await namaSku(lain.map((t) => t.sku));
  const other = lain.map((t) => ({ epc: t.epc, name: `${label(nama, t.sku)}${skuIni(t) ? ` (${toko.find((b) => b.id === t.branchId)?.name ?? "cabang lain"})` : ""}` }));
  await prisma.$transaction([
    prisma.rfidTag.deleteMany({ where: { epc: { in: added } } }),
    prisma.rfidTag.createMany({ data: added.map((epc) => ({ epc, sku, branchId, userId: ctx.userId })) }),
  ]);
  return { tagList: await tagsOf(sku), other };
}

/** Lepas tag dari SKU (Data Tag). */
export async function unpairTags(epcs: string[], rawSku: string): Promise<void> {
  await requireSalahSatu(["tag", "data-tag", "cek-sku"], "manage");
  const sku = rawSku.trim();
  await prisma.rfidTag.deleteMany({ where: { epc: { in: clean(epcs) }, sku: same(sku) } });
}

/** Pemilik tiap tag (yang belum terpasang tidak ada di hasil). */
export async function ownersOf(epcs: string[]): Promise<{ epc: string; name: string }[]> {
  await baca();
  const tags = await prisma.rfidTag.findMany({ where: { epc: { in: clean(epcs) } }, select: { epc: true, sku: true } });
  const nama = await namaSku(tags.map((t) => t.sku));
  return tags.map((t) => ({ epc: t.epc, name: label(nama, t.sku) }));
}

export type Barang = { id: string; name: string; mpName: string | null; variant: string | null; image: string | null; skus: string[]; shops: string[] };
const TOKO: Record<string, string> = { SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia", WEBSITE: "Tirtonic.com", BLIBLI: "Blibli" };

/** Varian sama di Shopee/Tokopedia/Tirtonic.com = 1 barang (nama + varian sama, seperti Cek SKU).
 *  Termasuk yang di Sampah Produk Master (kecuali dihapus permanen): dipilih di Pasangkan Tag → dikembalikan. */
async function semuaBarang() {
  // ponytail: muat semua varian lalu saring di memori; pindah ke query DB kalau terasa lambat.
  const items = await prisma.marketplaceItem.findMany({
    where: { purgedAt: null, shopId: { not: "demo" } },
    select: { id: true, platform: true, itemId: true, name: true, localName: true, variant: true, image: true, sku: true, localSku: true, deletedAt: true },
    orderBy: { name: "asc" },
  });
  const groups = new Map<string, typeof items>();
  for (const it of items) {
    const n = it.localName ?? it.name;
    const k = productKey(it.variant && !n.includes(it.variant) ? `${n} ${it.variant}` : n) || it.id;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(it);
  }
  return [...groups.values()];
}
const skuOf = (it: { sku: string | null; localSku: string | null }) => (it.localSku ?? it.sku ?? "").trim();

type Grup = Awaited<ReturnType<typeof semuaBarang>>[number];
type Acc = { name: string; foto: string | null };
/** Nama (+ foto) Accurate per grup (kunci = id item pertama): SKU = UPC Accurate, saran Cek SKU, atau HPP Accurate. */
async function namaAccurate(groups: Grup[]): Promise<Map<string, Acc>> {
  const [saran, hpp, db] = await Promise.all([
    prisma.skuCheck.findMany({ select: { itemId: true, saranUpc: true, saranNama: true } }),
    prisma.akHpp.findMany({ where: { status: "OK" }, select: { sku: true, namaAcc: true } }),
    accPerUpc(),
  ]);
  const perUpc = (u: string | null) => (u ? db.get(u.trim().toLowerCase())?.name ?? namaAccUpc(u) : null);
  const perItem = new Map(saran.map((x) => [x.itemId, { upc: x.saranUpc, nama: x.saranNama }]));
  const perSku = new Map(hpp.map((h) => [h.sku.toLowerCase(), h.namaAcc]));
  const out = new Map<string, Acc>();
  for (const g of groups) {
    const skus = [...new Set(g.map(skuOf).filter(Boolean))];
    const n = namaAccGrup(skus, g.flatMap((i) => perItem.get(i.id) ?? []), perSku, perUpc);
    if (n) out.set(g[0].id, { name: n, foto: skus.map((s) => db.get(s.toLowerCase())?.foto).find(Boolean) ?? null });
  }
  return out;
}

/** Cari barang untuk dipasangi SKU baru. Semua kata harus cocok: nama Accurate dulu (nama marketplace, varian, SKU lama tetap ikut sebagai cadangan). */
export async function cariBarang(raw: string): Promise<Barang[]> {
  await baca();
  const words = kataCari(raw);
  if (!words.length) return [];
  const groups = await semuaBarang();
  const acc = await namaAccurate(groups);
  // Semua kata cocok = paling atas; sisanya cukup mirip (nama Accurate ≠ marketplace, mis. warna beda), urut skor.
  const mp = groups
    .map((g) => ({ b: keBarang(g, acc.get(g[0].id)), skor: skorCari(words, `${acc.get(g[0].id)?.name ?? ""} ${g.map((i) => `${i.localName ?? ""} ${i.name} ${i.variant ?? ""} ${skuOf(i)}`).join(" ")}`), akurat: acc.has(g[0].id) }))
    .filter((x) => x.skor >= AMBANG_CARI);
  const hanyaAcc = await cariAccurate(words, new Set(groups.flatMap((g) => g.map((i) => skuOf(i).toLowerCase()))));
  // Satu daftar: skor dulu, lalu yang bernama Accurate, lalu nama (varian berdekatan).
  return [...mp, ...hanyaAcc]
    .sort((a, b) => b.skor - a.skor || Number(b.akurat) - Number(a.akurat) || a.b.name.localeCompare(b.b.name, "id"))
    .slice(0, 150) // ponytail: hasil longgar bisa ramai → 150 teratas; ketik kata lebih spesifik untuk mempersempit
    .map((x) => x.b);
}

/** Barang yang hanya ada di Produk Accurate (SKU-nya belum dipakai barang marketplace/web). id "acc:<SKU>" → dipilih = pakai SKU Accurate itu. */
async function cariAccurate(words: string[], dipakai: Set<string>) {
  const { idDihapus } = await import("@/server/produk-accurate");
  const rows = await prisma.produkAccurate.findMany({ where: { aktif: true, id: { notIn: await idDihapus() } }, select: { no: true, upc: true, name: true, fotoKey: true } });
  return rows
    .filter((r) => !dipakai.has((r.upc ?? r.no).toLowerCase()))
    .map((r) => ({ r, skor: skorCari(words, `${r.name} ${r.upc ?? ""} ${r.no}`) }))
    .filter((x) => x.skor >= AMBANG_CARI)
    .map(({ r, skor }) => ({ skor, akurat: true, b: { id: `acc:${r.upc ?? r.no}`, name: r.name, mpName: null, variant: null, image: r.fotoKey ? `/api/file?key=${encodeURIComponent(r.fotoKey)}` : null, skus: [r.upc ?? r.no], shops: ["Accurate saja"] } as Barang }));
}

const keBarang = (g: Grup, acc?: Acc): Barang => ({
  id: g[0].id,
  name: acc?.name ?? g[0].localName ?? g[0].name,
  mpName: acc ? g[0].localName ?? g[0].name : null,
  variant: g[0].variant,
  image: acc?.foto ?? g.find((i) => i.image)?.image ?? null,
  skus: [...new Set(g.map(skuOf).filter(Boolean))],
  shops: [...new Set(g.map((i) => `${TOKO[i.platform] ?? i.platform}${i.deletedAt ? " (di Sampah)" : ""}`))],
});

export type ProdukFoto = { image: string; name: string; varian: Barang[] };
/** Foto barang (JPEG base64) → 5 produk Produk Master dengan foto paling mirip, lengkap semua variannya. */
export async function cariFoto(b64: string): Promise<{ produk: ProdukFoto[]; siap: number; total: number }> {
  await baca();
  const { fotoMirip } = await import("@/server/foto-mirip");
  const [r, groups] = await Promise.all([fotoMirip(Buffer.from(b64, "base64")), semuaBarang()]);
  const acc = await namaAccurate(groups);
  const produk: ProdukFoto[] = [];
  const dipakai = new Set<string>();
  for (const url of r.urls) {
    // Produk = listing (platform+itemId) yang memakai foto ini; variannya = semua grup yang punya listing itu.
    const listing = new Set(groups.flat().filter((i) => i.image === url).map((i) => `${i.platform}:${i.itemId}`));
    const varian = groups.filter((g) => g.some((i) => listing.has(`${i.platform}:${i.itemId}`)));
    const k = varian.map((g) => g[0].id).sort().join();
    if (!varian.length || dipakai.has(k)) continue;
    dipakai.add(k);
    produk.push({ image: url, name: acc.get(varian[0][0].id)?.name ?? varian[0][0].localName ?? varian[0][0].name, varian: varian.map((g) => keBarang(g, acc.get(g[0].id))) });
    if (produk.length === 5) break;
  }
  return { produk, siap: r.siap, total: r.total };
}

/** Barang yang sekarang memakai SKU ini (Edit barang di Pasangkan Tag). */
export async function pemakaiSku(rawSku: string): Promise<string[]> {
  await baca();
  const s = rawSku.trim().toLowerCase();
  return (await semuaBarang()).flat().filter((i) => !i.deletedAt && skuOf(i).toLowerCase() === s).map((i) => `${i.localName ?? i.name}${i.variant ? ` · ${i.variant}` : ""} (${TOKO[i.platform] ?? i.platform})`);
}

/** SKU hasil scan → jadi SKU barang ini di semua toko, lalu dikirim ke Shopee & Tokopedia.
 *  edit = barang yang muncul salah: barang lain yang memakai SKU ini dikosongkan SKU-nya. */
export async function gantiSku(itemId: string, rawSku: string, edit = false): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireSalahSatu(["tag", "data-tag", "cek-sku"], "manage");
  const sku = rawSku.trim();
  if (!sku || /\s/.test(sku) || sku.length > 50) return { ok: false, message: "SKU tidak boleh kosong, berspasi, atau lebih dari 50 huruf." };
  const g = (await semuaBarang()).find((x) => x.some((i) => i.id === itemId));
  if (!g) return { ok: false, message: "Barang tidak ditemukan. Cari ulang." };
  const ids = g.map((i) => i.id);
  if (!edit) {
    const { clash } = await freeSku(ids, sku);
    if (clash) return { ok: false, message: clash };
  }
  const lama = [...new Set(g.map(skuOf).filter((s) => s && s.toLowerCase() !== sku.toLowerCase()))];
  let tags = 0;
  let kosong: string[] = [];
  await prisma.$transaction(async (tx) => {
    if (edit) {
      const salah = await tx.marketplaceItem.findMany({
        where: { id: { notIn: ids }, deletedAt: null, shopId: { not: "demo" }, OR: [{ localSku: same(sku) }, { localSku: null, sku: same(sku) }] },
        select: { id: true },
      });
      kosong = salah.map((i) => i.id);
      // "" (bukan null): null berarti kembali ke SKU marketplace, yang bisa jadi SKU salah ini juga.
      await tx.marketplaceItem.updateMany({ where: { id: { in: kosong } }, data: { localSku: "" } });
      await tx.skuCheck.updateMany({ where: { itemId: { in: kosong } }, data: { status: "nosku", sku: null, checkedById: ctx.userId, checkedAt: new Date(), pushedAt: null } });
    }
    await tx.marketplaceItem.updateMany({ where: { id: { in: ids } }, data: { localSku: sku, deletedAt: null } });
    // Keluar dari antrian Cek SKU supaya saran lama tidak menimpa SKU hasil scan.
    await tx.skuCheck.updateMany({ where: { itemId: { in: ids } }, data: { status: "done", sku, checkedById: ctx.userId, checkedAt: new Date(), pushedAt: new Date() } }); // dikirim di bawah
    // Tag di SKU lama ikut pindah, kecuali SKU lama masih dipakai barang lain.
    for (const s of lama) tags += await pindahSku(tx, s, sku);
  });
  // SKU baru langsung ke Shopee & Tokopedia (latar belakang; gagal → kirim ulang dari Produk Master).
  void import("@/server/marketplace/push-sku")
    .then((m) => m.pushSkus(ids.map((id) => ({ id, sku }))))
    .then((r) => r.sent && r.fail.length && console.error("[pasang tag] kirim SKU gagal", r.fail))
    .catch((e) => console.error("[pasang tag] kirim SKU", e));
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "rfid_ganti_sku", entity: "MarketplaceItem", entityId: itemId, before: { skus: lama }, after: { sku, ids, tags, kosong } });
  revalidatePath("/channel/produk");
  return { ok: true, message: `SKU ${lama.length ? `${lama.join(", ")} diganti jadi ${sku}` : `${sku} tersimpan`}.${tags ? ` ${tags} tag lama ikut pindah.` : ""}${kosong.length ? ` SKU di ${kosong.length} listing barang yang salah dikosongkan.` : ""}` };
}

/** Edit stok per cabang (Pasangkan Tag & Stok Gudang) → langsung ke Shopee & Tokopedia (tirtonic.com menyusul lewat sinkron stok). */
export async function simpanStok(rawSku: string, changes: { branchId: string; stock: number }[]): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireSalahSatu(["stok-gudang", "tag"], "manage");
  const sku = rawSku.trim();
  if (!sku || !changes.length) return { ok: false, message: "Tidak ada stok yang diubah." };
  if (changes.some((c) => !Number.isInteger(c.stock) || c.stock < 0 || c.stock > 9999)) return { ok: false, message: "Stok harus angka bulat 0–9999." };
  const toko = await tokoGudang();
  const results: Result[] = [];
  const gagal: string[] = [];
  for (const c of changes) {
    const t = toko.find((x) => x.id === c.branchId);
    // Kartu stok WMS: edit manual = PENYESUAIAN (angka absolut).
    const r = t ? (await catatGerak({ sku, branchId: c.branchId, jenis: "PENYESUAIAN", set: c.stock, userId: ctx.userId, catatan: "Edit stok (Stok Gudang / Pasangkan Tag)" })).results : [];
    if (!r.length) gagal.push(`${t?.label ?? "Cabang"}: tidak ada listing Shopee/Tokopedia dengan gudang cabang ini`);
    gagal.push(...r.filter((x) => x.error).map((x) => `${t?.label} ${TOKO[x.platform]}: ${x.error}`));
    results.push(...r);
  }
  // Barang tanpa listing marketplace tapi ada di Accurate → stok langsung ke Accurate (Penyesuaian Persediaan).
  let accMsg = "";
  if (!results.length) {
    const acc = await prisma.produkAccurate.findFirst({ where: { aktif: true, OR: [{ upc: same(sku) }, { upc: null, no: same(sku) }] }, select: { id: true } });
    if (acc) {
      const target = Object.fromEntries(changes.map((c) => [`Gudang ${toko.find((t) => t.id === c.branchId)?.label}`, c.stock]).filter(([g]) => /^Gudang (Jogja|Solo|Semarang)$/.test(String(g))));
      const r = await stokKeAccurate(ctx, acc.id, target);
      if (r.ok) gagal.length = 0;
      else gagal.splice(0, gagal.length, r.message);
      accMsg = r.ok ? r.message : "";
    }
  }
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "rfid_stok", entity: "MarketplaceItem", entityId: sku, after: { changes, results } });
  if (accMsg) return { ok: true, message: accMsg };
  revalidatePath("/channel/produk", "layout"); // termasuk halaman detail barang
  revalidatePath("/channel/produk-quantity");
  const base = `Stok tersimpan (${results.filter((r) => !r.error).length} perubahan listing).`;
  return { ok: !gagal.length, message: gagal.length ? `${base} Gagal ${gagal.length}: ${gagal.join(" · ")}` : base };
}

/** Restok (Produk Master → Restok): stok masuk ditambahkan ke stok cabang sekarang → langsung ke Shopee & Tokopedia.
 *  ponytail: jalan pintas sebelum alur Purchasing; stok sekarang dibaca di server saat simpan, bukan dari layar. */
export async function tambahStok(branchId: string, items: { sku: string; qty: number }[]): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireGudang();
  if (!items.length) return { ok: false, message: "Belum ada barang." };
  if (items.some((i) => !Number.isInteger(i.qty) || i.qty < 1 || i.qty > 9999)) return { ok: false, message: "Jumlah masuk harus angka bulat 1–9999." };
  const toko = await tokoGudang();
  const t = toko.find((x) => x.id === branchId);
  if (!t?.keys.length) return { ok: false, message: "Cabang ini belum punya gudang marketplace. Pilih gudangnya di Tirtonic POS → Per cabang." };
  const cat = await buildCatalog(null, toko);
  const gagal: string[] = [];
  const log: { sku: string; dari: number; jadi: number }[] = [];
  for (const i of items) {
    const it = cat.items.find((x) => x.key === i.sku.trim().toLowerCase());
    if (!it) { gagal.push(`SKU ${i.sku} tidak ada di Produk Master`); continue; }
    const dari = it.stocks.find((s) => s.branchId === branchId)?.stock ?? 0;
    // Kartu stok WMS: TERIMA (delta dari stok terkini marketplace, bukan angka di layar).
    const r = (await catatGerak({ sku: it.sku, nama: it.name, branchId, jenis: "TERIMA", qty: i.qty, userId: ctx.userId, refType: "RESTOK", catatan: "Restok" })).results;
    if (!r.length) gagal.push(`${it.name}: tidak ada listing Shopee/Tokopedia dengan gudang ${t.label}`);
    gagal.push(...r.filter((x) => x.error).map((x) => `${it.name} ${TOKO[x.platform]}: ${x.error}`));
    if (r.some((x) => !x.error)) log.push({ sku: it.sku, dari, jadi: dari + i.qty });
  }
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "restok", entity: "MarketplaceItem", entityId: t.label, after: { branchId, items, log } });
  revalidatePath("/channel/produk", "layout");
  revalidatePath("/channel/produk-quantity");
  const base = `${log.length} barang ditambah stoknya di ${t.label}.`;
  return { ok: !gagal.length, message: gagal.length ? `${base} Gagal ${gagal.length}: ${gagal.join(" · ")}` : base };
}

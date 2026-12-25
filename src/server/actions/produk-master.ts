"use server";

// Produk Master: edit nama & SKU + Sampah. Semua LOKAL di Tirtonichub — tidak dikirim ke marketplace.
import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { freeSku, pindahSku } from "@/server/sku-unique";
import { requireMenu } from "@/server/auth/akses";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import { loadProductGroupOf } from "@/server/marketplace/product-groups";
import { websiteRename } from "@/server/marketplace/website";
import { DEMO, PLATFORM_LABEL, activeShop, fresh } from "@/server/marketplace/sync";
import { updateItem as updateShopeeItem } from "@/server/marketplace/shopee-product";
import { partialEditProduct } from "@/server/marketplace/tiktok-product";
import { bolehUbah } from "@/lib/flags";
import { pushSkus } from "@/server/marketplace/push-sku";
import { pushMarketplaceToWebCore, pushPoToWebCore } from "@/server/marketplace/website-import";

type Res = { ok: boolean; message?: string };

/** Semua baris (varian) dari produk ini + produk bernama sama di toko lain. */
async function groupWhere(platform: string, itemId: string, trash: boolean) {
  const g = await loadProductGroupOf(platform, itemId, trash);
  const ls = g?.listings ?? [{ platform, itemId }];
  return { OR: ls.map((l) => ({ platform: l.platform, itemId: l.itemId })) };
}

async function log(action: string, entityId: string, after: object) {
  const ctx = await requireMenu("produk");
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action, entity: "MarketplaceItem", entityId, after });
}

export async function renameProduct(platform: string, itemId: string, name: string): Promise<Res> {
  await requireMenu("produk");
  const n = name.replace(/\s+/g, " ").trim();
  if (n.length < 3) return { ok: false, message: "Nama minimal 3 huruf." };
  if (n.length > 255) return { ok: false, message: "Nama maksimal 255 huruf." };
  const where = await groupWhere(platform, itemId, false);
  // Kirim nama ke tiap toko yang boleh diubah (Tirtonic.com / Shopee / Tokopedia sesuai saklar).
  // Raket pecahan web (induk) punya nama per varian sendiri → tidak ikut diganti.
  const listings = await prisma.marketplaceItem.findMany({ where: { AND: [where, { shopId: { not: DEMO }, induk: null }] }, select: { platform: true, itemId: true }, distinct: ["platform", "itemId"] });
  const sent: string[] = [];
  const fail: string[] = [];
  for (const l of listings.filter((x) => bolehUbah(x.platform))) {
    try {
      if (l.platform === "WEBSITE") await websiteRename(l.itemId, n);
      else {
        const shop = await fresh((await activeShop(l.platform as "SHOPEE" | "TOKOPEDIA"))!);
        if (l.platform === "SHOPEE") await updateShopeeItem({ token: shop.accessToken, shopId: shop.shopId }, l.itemId, { name: n });
        else await partialEditProduct({ token: shop.accessToken, cipher: shop.cipher ?? "" }, l.itemId, { title: n });
      }
      sent.push(PLATFORM_LABEL[l.platform as keyof typeof PLATFORM_LABEL] ?? l.platform);
    } catch (e) {
      fail.push(`${PLATFORM_LABEL[l.platform as keyof typeof PLATFORM_LABEL] ?? l.platform}: ${e instanceof Error ? e.message : "gagal"}`);
    }
  }
  await prisma.marketplaceItem.updateMany({ where: { AND: [where, { induk: null }] }, data: { localName: n } });
  await log("produk_rename", `${platform}:${itemId}`, { name: n, sent, fail });
  revalidatePath("/channel/produk");
  if (fail.length) return { ok: false, message: `Nama tersimpan${sent.length ? `, terkirim ke ${sent.join(", ")}` : ""}. Gagal: ${fail.join(" · ")}` };
  return { ok: true, message: sent.length ? `Nama tersimpan & ikut diubah di ${sent.join(", ")}.` : "Nama tersimpan." };
}

export async function setItemSku(id: string, sku: string): Promise<Res & { sku?: string }> {
  await requireMenu("produk");
  const it = await prisma.marketplaceItem.findUnique({ where: { id } });
  if (!it) return { ok: false, message: "Varian tidak ditemukan." };
  const want = sku.trim().slice(0, 99);
  // SKU sudah dipakai → otomatis ditambah angka acak supaya tetap tersimpan.
  const { sku: s, clash } = want ? await freeSku([id], want) : { sku: "", clash: null };
  // Kosong / sama dengan SKU marketplace → kembali pakai SKU asli.
  const localSku = !s || s === it.sku ? null : s;
  const lama = (it.localSku ?? it.sku ?? "").trim();
  const baru = (localSku ?? it.sku ?? "").trim();
  // Tag RFID & stok Hub ikut SKU baru bila SKU lama tak dipakai lagi.
  const tags = await prisma.$transaction(async (tx) => {
    await tx.marketplaceItem.update({ where: { id }, data: { localSku } });
    return pindahSku(tx, lama, baru);
  });
  await log("produk_sku", id, { sku: localSku ?? it.sku, ...(clash ? { asked: want } : {}), ...(tags ? { tags } : {}) });
  if (clash) return { ok: true, sku: s, message: `${clash} Disimpan sebagai ${s}. Klik Live ke marketplace untuk mengirim.` };
  return { ok: true, message: `SKU tersimpan${tags ? `, ${tags} tag RFID & stok Hub ikut pindah` : ""}. Klik Live ke marketplace untuk mengirim.` };
}

/** Tombol "Live ke marketplace" per produk: kirim SKU Tirtonichub yang belum sama ke Shopee & Tokopedia. */
export async function pushProductSku(platform: string, itemId: string): Promise<Res> {
  await requireMenu("produk");
  const where = await groupWhere(platform, itemId, false);
  const items = await prisma.marketplaceItem.findMany({
    where: { AND: [where, { deletedAt: null, localSku: { not: null }, platform: { in: ["SHOPEE", "TOKOPEDIA"] } }] },
    select: { id: true, localSku: true },
  });
  if (!items.length) return { ok: true, message: "Semua SKU sudah sama dengan marketplace." };
  const r = await pushSkus(items.map((i) => ({ id: i.id, sku: i.localSku! })));
  await log("produk_sku_live", `${platform}:${itemId}`, r);
  revalidatePath(`/channel/produk/${platform}/${itemId}`);
  if (r.fail.length) return { ok: false, message: `${r.sent} SKU terkirim. Gagal: ${r.fail.join(" · ")}` };
  return { ok: true, message: `${r.sent} SKU terkirim ke marketplace.` };
}

export async function trashProduct(platform: string, itemId: string): Promise<Res> {
  await requireMenu("produk");
  const where = await groupWhere(platform, itemId, false);
  await prisma.marketplaceItem.updateMany({ where, data: { deletedAt: new Date() } });
  await log("produk_trash", `${platform}:${itemId}`, {});
  revalidatePath("/channel/produk");
  return { ok: true, message: "Produk dipindah ke Sampah." };
}

/** Hapus 1 varian dobel dari Tirtonichub saja (marketplace tak diubah). Sync tak memulihkan; pulihkan lewat Sampah. */
export async function trashVariant(id: string): Promise<Res> {
  await requireMenu("produk");
  const it = await prisma.marketplaceItem.update({ where: { id }, data: { deletedAt: new Date() } }).catch(() => null);
  if (!it) return { ok: false, message: "Varian tidak ditemukan." };
  await log("produk_trash_varian", id, { platform: it.platform, itemId: it.itemId, variant: it.variant ?? it.name });
  revalidatePath("/channel/produk");
  return { ok: true, message: "Varian dipindah ke Sampah." };
}

/** Hapus semua varian 1 listing (mis. listing lama dobel) dari Tirtonichub saja. Pulihkan lewat Sampah. */
export async function trashListing(platform: string, itemId: string): Promise<Res> {
  await requireMenu("produk");
  const { count } = await prisma.marketplaceItem.updateMany({ where: { platform, itemId, deletedAt: null }, data: { deletedAt: new Date() } });
  await log("produk_trash_listing", `${platform}:${itemId}`, { count });
  revalidatePath("/channel/produk");
  return { ok: true, message: `${count} varian dipindah ke Sampah.` };
}

export async function restoreProduct(platform: string, itemId: string): Promise<Res> {
  await requireMenu("produk");
  const where = await groupWhere(platform, itemId, true);
  await prisma.marketplaceItem.updateMany({ where: { AND: [where, { purgedAt: null }] }, data: { deletedAt: null } });
  await log("produk_restore", `${platform}:${itemId}`, {});
  revalidatePath("/channel/produk");
  return { ok: true, message: "Produk dipulihkan." };
}

/** Tombol "Export ke Web" per produk di Produk Master: kirim 1 produk Tokopedia (atau Shopee kalau tak ada di Tokopedia) ke tirtonic.com. */
export async function pushProductToWeb(itemId: string, platform: "TOKOPEDIA" | "SHOPEE" = "TOKOPEDIA"): Promise<Res> {
  await requireMenu("produk");
  const r = await pushMarketplaceToWebCore(platform === "SHOPEE" ? "SHOPEE" : "TOKOPEDIA", [itemId]);
  if (r.total === 0) return { ok: false, message: `Produk ${platform === "SHOPEE" ? "Shopee" : "Tokopedia"} tidak ditemukan / nonaktif.` };
  if (r.total > 0) await log("produk_ke_web", `${platform}:${itemId}`, { created: r.created, updated: r.updated });
  revalidatePath("/channel/produk");
  if (r.failed.length) return { ok: false, message: r.failed[0] };
  return { ok: true, message: r.created ? "Masuk ke web." : "Diperbarui di web (ditimpa)." };
}

/** Tombol "Export sebagai PO": listing Shopee berstatus Pre-Order → produk PO di tirtonic.com (sinkron tiap jam setelahnya). */
export async function pushProductToWebPo(itemId: string): Promise<Res> {
  await requireMenu("produk");
  const r = await pushPoToWebCore([itemId], true);
  if (r.total === 0) return { ok: false, message: r.message.includes("contoh") ? r.message : "Produk Shopee tidak ditemukan / nonaktif." };
  if (r.total < 0) return { ok: false, message: r.message };
  await log("produk_ke_web_po", `SHOPEE:${itemId}`, { created: r.created, updated: r.updated });
  revalidatePath("/channel/produk");
  if (r.failed.length) return { ok: false, message: r.failed[0] };
  return { ok: true, message: r.created ? "Masuk ke web sebagai PO." : "PO di web diperbarui." };
}

/** Pilih banyak (Produk Master & Sampah): checkbox name="pick", value = "PLATFORM:itemId,PLATFORM:itemId" (semua listing 1 produk). */
function pickedWhere(fd: FormData) {
  const ls = fd.getAll("pick").flatMap((v) => String(v).split(",")).map((x) => x.split(":")).filter((x) => x.length === 2 && x[0] && x[1]);
  return { n: fd.getAll("pick").length, where: { OR: ls.map(([platform, itemId]) => ({ platform, itemId })) } };
}

export async function trashPicked(fd: FormData): Promise<void> {
  await requireMenu("produk");
  const { n, where } = pickedWhere(fd);
  if (!n) return;
  await prisma.marketplaceItem.updateMany({ where: { AND: [where, { deletedAt: null }] }, data: { deletedAt: new Date() } });
  await log("produk_trash_banyak", `${n} produk`, { pick: fd.getAll("pick") });
  revalidatePath("/channel/produk", "layout");
}

export async function restorePicked(fd: FormData): Promise<void> {
  await requireMenu("produk");
  const { n, where } = pickedWhere(fd);
  if (!n) return;
  await prisma.marketplaceItem.updateMany({ where: { AND: [where, { purgedAt: null }] }, data: { deletedAt: null } });
  await log("produk_restore_banyak", `${n} produk`, { pick: fd.getAll("pick") });
  revalidatePath("/channel/produk", "layout");
}

/** Hapus permanen dari Sampah: hilang dari Tirtonichub. Baris tetap disimpan (purgedAt) supaya sinkron marketplace tidak memunculkannya lagi. */
export async function purgePicked(fd: FormData): Promise<void> {
  await requireMenu("produk");
  const { n, where } = pickedWhere(fd);
  if (!n) return;
  await prisma.marketplaceItem.updateMany({ where: { AND: [where, { deletedAt: { not: null } }] }, data: { purgedAt: new Date() } });
  await log("produk_hapus_permanen", `${n} produk`, { pick: fd.getAll("pick") });
  revalidatePath("/channel/produk", "layout");
}

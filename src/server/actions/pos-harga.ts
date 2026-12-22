"use server";

import { bacaXlsx } from "@/server/xlsx-baca";
import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireMenu } from "@/server/auth/akses";
import { clientMeta } from "@/server/request-meta";
import { logActivity } from "@/server/activity-log";
import { bacaDaftarBarang, petakanHarga } from "@/lib/pos-harga";
import { skuDari } from "@/server/pos-catalog";
import { siapkan, cocokkan } from "@/lib/akuntansi/cocok-nama";
import { simpanHargaToko } from "@/server/pos-harga";

/** Upload ekspor "Barang & Jasa" Accurate (boleh beberapa file; Accurate membatasi 1.000 barang per file) → harga toko kasir. */
export async function imporHargaPos(form: FormData): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireMenu("pos");
  const files = form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { ok: false, message: "Pilih file .xlsx ekspor Barang & Jasa dari Accurate." };
  const list = [];
  for (const f of files) {
    const rows = await bacaXlsx(f);
    if (!rows) return { ok: false, message: `${f.name}: bukan file Excel (.xlsx).` };
    const b = bacaDaftarBarang(rows);
    if (!b.length) return { ok: false, message: `${f.name}: kolom "Kode Barang" / "Def. Hrg. Jual Satuan #1" tidak ditemukan.` };
    list.push(...b);
  }
  const [items, hpp] = await Promise.all([
    prisma.marketplaceItem.findMany({ where: { deletedAt: null }, select: { platform: true, itemId: true, modelId: true, sku: true, localSku: true, name: true, localName: true, variant: true } }),
    prisma.akHpp.findMany({ where: { status: "OK" }, select: { sku: true, kodeAcc: true } }),
  ]);
  const hubSku = new Set(items.map((i) => skuDari(i).trim().toLowerCase()).filter(Boolean));
  const harga = petakanHarga(list, hubSku, new Map(hpp.map((h) => [h.kodeAcc, h.sku])));
  const lewatKode = Object.keys(harga).length;
  // Sisa: cocokkan lewat nama (pencocok HPP). Hanya yang yakin; yang ragu tetap harga web / marketplace.
  const idx = siapkan(list.map((b) => ({ kode: b.kode, nama: b.nama, hpp: b.harga })));
  let ragu = 0;
  for (const i of items) {
    const sku = skuDari(i).trim().toLowerCase();
    if (!sku || sku in harga) continue;
    const c = cocokkan({ sku, nama: i.localName ?? i.name, varian: i.variant }, idx);
    if (c && !c.ragu) harga[sku] = c.acc.hpp;
    else if (c) ragu++;
  }
  // Varian lain (beda ukuran) dari produk yang sama ikut harga Accurate saudaranya, asal harga saudaranya seragam.
  const produk = new Map<string, string[]>();
  for (const i of items) {
    const sku = skuDari(i).trim().toLowerCase();
    if (sku && i.itemId) (produk.get(`${i.platform}:${i.itemId}`) ?? produk.set(`${i.platform}:${i.itemId}`, []).get(`${i.platform}:${i.itemId}`)!).push(sku);
  }
  let saudara = 0;
  for (const skus of produk.values()) {
    const ada = new Set(skus.filter((s) => s in harga).map((s) => harga[s]));
    if (ada.size !== 1) continue;
    const h = [...ada][0];
    for (const s of skus) if (!(s in harga)) (harga[s] = h), saudara++;
  }
  const n = Object.keys(harga).length;
  await simpanHargaToko({ per: new Date().toISOString(), oleh: ctx.userId, n, harga });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "pos_harga_toko", entity: "AkSetting", entityId: "pos:harga", after: { file: files.length, barangAccurate: list.length, cocok: n, lewatKode, saudara, ragu } });
  revalidatePath("/channel/pos/produk");
  return { ok: true, message: `${list.length} barang Accurate dibaca, ${n} cocok ke SKU Hub (${lewatKode} lewat barcode/kode, ${n - lewatKode - saudara} lewat nama, ${saudara} ikut harga ukuran lain; ${hubSku.size - n} tetap harga web/marketplace). Kasir memakai harga ini mulai sekarang.` };
}

/** Isi / ubah harga toko 1 SKU manual (barang yang belum ada di Accurate). price 0 = hapus harga. */
export async function isiHargaToko(sku: string, price: number): Promise<{ ok: boolean; message?: string }> {
  const ctx = await requireMenu("pos");
  const s = sku.trim().toLowerCase();
  if (!s) return { ok: false, message: "SKU kosong." };
  const p = Math.round(Number(price) || 0);
  if (p < 0) return { ok: false, message: "Harga tidak valid." };
  const { hargaToko, simpanHargaToko } = await import("@/server/pos-harga");
  const cur = await hargaToko();
  const harga = { ...(cur?.harga ?? {}) };
  if (p > 0) harga[s] = p; else delete harga[s];
  await simpanHargaToko({ per: new Date().toISOString(), oleh: ctx.userId, n: Object.keys(harga).length, harga });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "pos_harga_isi", entity: "AkSetting", entityId: "pos:harga", after: { sku: s, price: p } }).catch(() => null);
  revalidatePath("/channel/pos/produk");
  return { ok: true };
}

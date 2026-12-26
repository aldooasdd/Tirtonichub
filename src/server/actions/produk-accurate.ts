"use server";

import { revalidatePath } from "next/cache";
import { requireMenu } from "@/server/auth/akses";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import { prisma } from "@/server/db";
import { setDihapus, simpanUpcAccurate, sinkronProdukAccurate } from "@/server/produk-accurate";
import { pindahSku } from "@/server/sku-unique";

/** Tombol "Sinkron sekarang": jalan di latar (±2 menit + unduh foto baru), halaman cukup dimuat ulang. */
export async function mulaiSinkronAccurate(): Promise<void> {
  const ctx = await requireMenu("produk-accurate", "manage");
  void sinkronProdukAccurate();
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "produk_accurate_sinkron", entity: "ProdukAccurate", entityId: "semua" });
  await new Promise((r) => setTimeout(r, 1500)); // status "sedang sinkron" sempat tersimpan
  revalidatePath("/channel/produk/accurate");
}

/** Hapus (sembunyikan) barang yang sudah tidak ada; balik = pulihkan. Data Accurate tidak diubah. */
export async function hapusProdukAccurate(ids: number[], balik: boolean): Promise<number> {
  const ctx = await requireMenu("produk-accurate", "manage");
  ids = ids.map(Number).filter(Number.isInteger);
  if (!ids.length) return 0;
  await setDihapus(ids, !balik);
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: balik ? "produk_accurate_pulihkan" : "produk_accurate_hapus", entity: "ProdukAccurate", entityId: ids.slice(0, 50).join(",") });
  revalidatePath("/channel/produk/accurate");
  return ids.length;
}

/** Isi barcode barang Accurate yang masih kosong → disimpan ke Accurate (API) + Hub. Tidak bisa menimpa barcode yang sudah ada.
 *  Tag RFID & stok Hub yang terpasang di Kode Barang ikut pindah ke barcode. */
export async function isiBarcodeAccurate(id: number, raw: string): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireMenu("produk-accurate", "manage");
  const upc = raw.trim();
  if (!/^\d{8,14}$/.test(upc)) return { ok: false, message: "Barcode harus angka 8–14 digit." };
  const p = await prisma.produkAccurate.findUnique({ where: { id: Number(id) } });
  if (!p) return { ok: false, message: "Barang tidak ditemukan." };
  if (p.upc) return { ok: false, message: `Barang ini sudah punya barcode ${p.upc}.` };
  const same = { equals: upc, mode: "insensitive" as const };
  const lain = await prisma.produkAccurate.findFirst({ where: { id: { not: p.id }, aktif: true, OR: [{ upc: same }, { no: same }] }, select: { name: true } });
  if (lain) return { ok: false, message: `Barcode ${upc} sudah dipakai ${lain.name}.` };
  try {
    await simpanUpcAccurate(p.id, upc);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  let tags = 0;
  await prisma.$transaction(async (tx) => {
    await tx.produkAccurate.update({ where: { id: p.id }, data: { upc } });
    tags = await pindahSku(tx, p.no, upc);
  });
  // Listing marketplace yang sudah pakai barcode ini: tampilkan supaya bisa dicek barangnya benar.
  const mp = await prisma.marketplaceItem.findFirst({ where: { deletedAt: null, OR: [{ localSku: same }, { localSku: null, sku: same }] }, select: { name: true, localName: true, variant: true } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "produk_accurate_barcode", entity: "ProdukAccurate", entityId: String(p.id), after: { no: p.no, name: p.name, upc, tags } });
  revalidatePath("/channel/produk/accurate");
  return { ok: true, message: `Barcode ${upc} tersimpan di Accurate.${tags ? ` ${tags} tag ikut pindah.` : ""}${mp ? ` Dipakai juga listing: ${mp.localName ?? mp.name}${mp.variant ? ` (${mp.variant})` : ""}.` : ""}` };
}

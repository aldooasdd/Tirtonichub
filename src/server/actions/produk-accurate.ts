"use server";

import { revalidatePath } from "next/cache";
import { requireMenu } from "@/server/auth/akses";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import { prisma } from "@/server/db";
import { buatItemAccurate, penyesuaianAccurate, setDihapus, simpanUpcAccurate, sinkronProdukAccurate, stokItemAccurate } from "@/server/produk-accurate";
import { KATEGORI_ACC, SATUAN_ACC } from "@/lib/produk-accurate";
import { pindahSku } from "@/server/sku-unique";
import { putObject } from "@/server/storage";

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

export type VarianBaru = { nama: string; upc: string; harga: number; stok: Record<string, number> };
export type HasilTambah = { ok: boolean; message: string; dibuat?: { sku: string; name: string }[] };
const GUDANG_BARU = ["Jogja", "Solo", "Semarang"]; // gudang Accurate = "Gudang <cabang>"

/** Tambah produk baru (per varian = 1 barang Accurate "Nama - Varian") dari Hub → Accurate (API) + langsung masuk Produk Accurate.
 *  Stok awal per cabang = saldo awal Accurate (harga modal wajib). Foto disimpan di Hub (tetap dipakai selama Accurate belum punya foto). */
export async function tambahProdukAccurate(input: { name: string; kategori: string; satuan: string; modal: number; foto?: { base64: string; mime: string } | null; varian: VarianBaru[] }): Promise<HasilTambah> {
  const ctx = await requireMenu("produk-accurate", "manage");
  const base = input.name.replace(/\s+/g, " ").trim();
  if (base.length < 3 || base.length > 90) return { ok: false, message: "Nama produk 3–90 huruf." };
  if (!(KATEGORI_ACC as readonly string[]).includes(input.kategori)) return { ok: false, message: "Pilih kategori." };
  if (!(SATUAN_ACC as readonly string[]).includes(input.satuan)) return { ok: false, message: "Pilih satuan." };
  const vs = (input.varian ?? []).slice(0, 30).map((v) => {
    const nama = v.nama.replace(/\s+/g, " ").trim();
    const stok = Object.fromEntries(GUDANG_BARU.map((g) => [g, Math.max(0, Math.round(Number(v.stok?.[g]) || 0))]));
    return { name: nama ? `${base} - ${nama}` : base, upc: v.upc.trim() || null, harga: Math.round(Number(v.harga) || 0), stok };
  });
  if (!vs.length) return { ok: false, message: "Isi minimal 1 varian." };
  if (new Set(vs.map((v) => v.name.toLowerCase())).size < vs.length) return { ok: false, message: "Nama varian ada yang sama." };
  const upcs = vs.flatMap((v) => (v.upc ? [v.upc] : []));
  if (new Set(upcs).size < upcs.length) return { ok: false, message: "Barcode varian ada yang sama." };
  for (const v of vs) {
    if (v.harga < 1000 || v.harga > 100_000_000) return { ok: false, message: `${v.name}: harga jual tidak valid.` };
    if (v.upc && !/^\d{8,14}$/.test(v.upc)) return { ok: false, message: `${v.name}: barcode harus angka 8–14 digit.` };
  }
  const modal = Math.round(Number(input.modal) || 0);
  const adaStok = vs.some((v) => Object.values(v.stok).some((q) => q > 0));
  if (adaStok && (modal < 1 || modal > 100_000_000)) return { ok: false, message: "Isi harga modal (dipakai untuk saldo awal stok di Accurate)." };
  const same = (x: string) => ({ equals: x, mode: "insensitive" as const });
  const dobel = await prisma.produkAccurate.findFirst({ where: { aktif: true, OR: [...vs.map((v) => ({ name: same(v.name) })), ...upcs.flatMap((u) => [{ upc: same(u) }, { no: same(u) }])] }, select: { name: true, upc: true } });
  if (dobel) return { ok: false, message: `Sudah ada di Accurate: ${dobel.name}${dobel.upc ? ` (${dobel.upc})` : ""}.` };

  let fotoKey: string | null = null;
  if (input.foto?.base64) {
    const buf = Buffer.from(input.foto.base64, "base64");
    if (buf.length > 8_000_000 || !/^image\//.test(input.foto.mime)) return { ok: false, message: "Foto tidak valid (maks 8 MB)." };
    fotoKey = `produk-accurate/hub-${Date.now()}.${input.foto.mime.split("/")[1] ?? "jpg"}`;
    await putObject(fotoKey, buf, input.foto.mime);
  }

  const dibuat: { sku: string; name: string }[] = [];
  const kurang: string[] = [];
  for (const v of vs) {
    const stok = GUDANG_BARU.map((g) => ({ gudang: `Gudang ${g}`, qty: v.stok[g] }));
    let baru;
    try {
      baru = await buatItemAccurate({ name: v.name, kategori: input.kategori, satuan: input.satuan, harga: v.harga, upc: v.upc, modal, stok });
    } catch (e) {
      const m = (e as Error).message;
      const sudah = dibuat.length ? ` ${dibuat.length} varian sebelumnya sudah dibuat.` : "";
      if (dibuat.length) await logActivity({ ...ctx, ip: (await clientMeta()).ip }, { action: "produk_accurate_tambah", entity: "ProdukAccurate", entityId: dibuat.map((d) => d.sku).join(","), after: { base, dibuat, gagal: v.name } });
      revalidatePath("/channel/produk/accurate");
      return { ok: false, message: `${v.name}: ${m}.${sudah}`, dibuat };
    }
    const total = stok.reduce((n, x) => n + x.qty, 0);
    if (total && baru.stokMasuk !== total) kurang.push(v.name);
    const stokMap = Object.fromEntries(stok.filter((x) => x.qty > 0).map((x) => [x.gudang, x.qty]));
    await prisma.produkAccurate.upsert({ where: { id: baru.id }, create: { id: baru.id, no: baru.no, upc: v.upc, name: v.name, harga: v.harga, stok: stokMap, fotoKey }, update: { no: baru.no, upc: v.upc, name: v.name, harga: v.harga, stok: stokMap, fotoKey, aktif: true } });
    dibuat.push({ sku: v.upc ?? baru.no, name: v.name });
  }
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "produk_accurate_tambah", entity: "ProdukAccurate", entityId: dibuat.map((d) => d.sku).join(","), after: { base, kategori: input.kategori, satuan: input.satuan, modal, varian: vs, foto: !!fotoKey } });
  revalidatePath("/channel/produk/accurate");
  return { ok: true, message: `${dibuat.length} barang dibuat di Accurate.${kurang.length ? ` Stok awal belum tercatat di Accurate untuk: ${kurang.join(", ")} — isi lewat penyesuaian di Accurate.` : ""}`, dibuat };
}

const GUDANG_EDIT = ["Gudang Jogja", "Gudang Solo", "Gudang Semarang"];
/** Edit stok fisik per gudang → Penyesuaian Persediaan di Accurate (selisih dari stok Accurate saat ini). Modal = rata-rata Accurate; barang baru tanpa modal → isi modal. */
export async function ubahStokAccurate(id: number, target: Record<string, number>, modalBaru?: number): Promise<{ ok: boolean; message: string; stok?: Record<string, number> }> {
  const ctx = await requireMenu("produk-accurate", "manage");
  for (const [g, q] of Object.entries(target)) {
    if (!GUDANG_EDIT.includes(g)) return { ok: false, message: "Gudang tidak dikenal." };
    if (!Number.isFinite(q) || q < 0 || q > 9999 || Math.round(q * 2) !== q * 2) return { ok: false, message: "Stok 0–9999 (kelipatan 0,5)." };
  }
  let cur: Awaited<ReturnType<typeof stokItemAccurate>>;
  try {
    cur = await stokItemAccurate(Number(id));
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const baris = Object.entries(target).map(([gudang, q]) => ({ gudang, selisih: q - (cur.stok[gudang] ?? 0) })).filter((b) => b.selisih !== 0);
  if (!baris.length) return { ok: true, message: "Stok sudah sama dengan Accurate.", stok: cur.stok };
  const modal = cur.modal > 0 ? cur.modal : Math.round(modalBaru ?? 0);
  if (baris.some((b) => b.selisih > 0) && modal <= 0) return { ok: false, message: "Barang ini belum punya harga modal di Accurate — isi harga modal dulu." };
  let no: string;
  try {
    no = await penyesuaianAccurate({ no: cur.no, modal, ket: `Edit stok Tirtonichub (${cur.name})`, baris });
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const baru = await stokItemAccurate(Number(id)).catch(() => null);
  if (baru) await prisma.produkAccurate.update({ where: { id: Number(id) }, data: { stok: baru.stok } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "produk_accurate_stok", entity: "ProdukAccurate", entityId: String(id), before: { stok: cur.stok }, after: { stok: baru?.stok ?? null, no, modal, baris } });
  revalidatePath("/channel/produk/accurate");
  const beda = baru && Object.entries(target).some(([g, q]) => (baru.stok[g] ?? 0) !== q);
  return { ok: !beda, message: beda ? `Penyesuaian ${no} tersimpan, tapi stok Accurate belum sama — cek di Accurate.` : `Stok tersimpan di Accurate (${no}).`, stok: baru?.stok };
}

"use server";

import { CATS } from "@/lib/media/schedule";
import { randomUUID } from "node:crypto";
import { queueNewItem } from "@/server/push/jobs";
import { prisma } from "@/server/db";
import { requireFinance, requireStock } from "@/server/auth/rbac";
import { isSuperRole } from "@/lib/roles";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import { makeKey, putObject } from "@/server/storage";
import { parseNotaViaN8n, type NotaItem } from "@/server/n8n-nota";
import { brandByKey } from "@/lib/distributors";
import { learnedPrompt, ocrRow, ocrRows } from "@/lib/ocr-learn";
import { computeSellPrice } from "@/lib/pricing";
import { notifyBosses } from "@/server/notify";
import { dateKeyWIB } from "@/server/attendance/logic";

export type ActionResult = { ok: boolean; message?: string };

export type ScanResult = {
  ok: boolean;
  message?: string;
  batchId?: string;
  notaPhotoKey?: string;
  items?: NotaItem[];
  ocr?: boolean; // true bila n8n mengisi, false bila manual
};

/** Upload foto nota + OCR via n8n. Tidak menyimpan DB (biar diedit dulu). */
export async function scanNota(imageBase64: string, mimeType: string, brandKey?: string, strips?: string[], text?: string): Promise<ScanResult> {
  await requireFinance();
  if (!imageBase64) return { ok: false, message: "Foto nota kosong." };
  const b = brandByKey(brandKey);
  // Strip OCR dari browser (input tak tepercaya): hanya string, maks 80 potong (±13 halaman A4).
  const okStrips = Array.isArray(strips) ? strips.filter((s) => typeof s === "string" && s).slice(0, 80) : [];
  const okText = typeof text === "string" ? text.slice(0, 200_000) : "";

  const ext = mimeType.includes("pdf") ? "pdf" : mimeType.includes("png") ? "png" : "jpg";
  const key = makeKey("nota", ext);
  try {
    const buf = Buffer.from(imageBase64, "base64");
    await putObject(key, buf, mimeType || "image/jpeg");
  } catch {
    return { ok: false, message: "Gagal simpan foto nota." };
  }

  // Koreksi Finance terakhir untuk brand ini → contoh tambahan di prompt (AI makin pintar).
  const samples = b
    ? await prisma.ocrSample.findMany({
        where: { brandKey: b.key, finalRows: { not: null } },
        orderBy: { updatedAt: "desc" },
        take: 2,
      })
    : [];
  const learned = learnedPrompt(samples.map((s) => ({ aiRows: s.aiRows, finalRows: s.finalRows ?? "" })));
  const items = await parseNotaViaN8n(imageBase64, mimeType, b ? { brand: b.brand, distributor: b.distributor, brandKey: b.key, learned } : undefined, okStrips, okText);
  const batchId = randomUUID();
  if (b && items?.length) {
    await prisma.ocrSample
      .create({ data: { batchId, brandKey: b.key, aiRows: ocrRows(items.map((i) => ocrRow(i.name, i.qty, i.unitPrice, i.totalPrice))) } })
      .catch(() => {}); // belajar = bonus, jangan gagalkan scan
  }
  return {
    ok: true,
    batchId,
    notaPhotoKey: key,
    items: items ?? [],
    ocr: items !== null,
  };
}

type SaveItem = {
  name: string;
  brand?: string | null;
  color?: string | null;
  size?: string | null;
  sku?: string | null;
  qty: number;
  unit?: string | null;
  listPrice?: number; // @Harga per unit (sesuai PI). Fallback: unitPrice.
  discount?: number; // Diskon baris (rupiah)
  unitPrice: number; // kompat lama; dipakai sbg listPrice bila listPrice absen
  currency?: string; // IDR | SGD (hanya dipakai saat buat batch)
  supplier?: string | null;
  notaDate?: string | null;
};

const clean = (v: string | null | undefined, max: number): string | null =>
  v?.trim() ? v.trim().slice(0, max) : null;

const currencyOf = (c: unknown) => (c === "SGD" ? "SGD" : "IDR");

/** @Harga + Diskon + qty → kolom harga tersimpan. unitPrice = modal net/unit.
 *  IDR: 2 desimal (PI kadang @30.208,34 / diskon 652.501,44) + harga jual otomatis.
 *  SGD: @Harga 4 desimal (175/16 = 10.9375, biar Total = @Harga×qty persis), tanpa harga jual
 *  (rumus jual khusus rupiah). */
function priceCols(i: SaveItem, currency: string) {
  const idr = currency === "IDR";
  const r = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;
  const qty = Math.max(1, Math.round(i.qty) || 1);
  const listPrice = Math.max(0, r(i.listPrice ?? i.unitPrice, idr ? 2 : 4) || 0);
  const discount = Math.min(listPrice * qty, Math.max(0, r(i.discount ?? 0, 2) || 0));
  const unitPrice = r((listPrice * qty - discount) / qty, idr ? 2 : 4); // net/unit
  return { listPrice, discount, unitPrice, sellPrice: idr ? computeSellPrice(unitPrice) : null };
}

/** Simpan kartu produk mentah (status DRAFT). */
export async function saveRawBatch(input: {
  batchId: string;
  notaPhotoKey?: string | null;
  items: SaveItem[];
}): Promise<ActionResult> {
  const ctx = await requireFinance();
  const items = input.items.filter((i) => i.name.trim());
  if (items.length === 0) return { ok: false, message: "Tidak ada item." };

  await prisma.rawProduct.createMany({
    data: items.map((i) => {
      const currency = currencyOf(i.currency);
      const p = priceCols(i, currency);
      return {
      batchId: input.batchId,
      name: i.name.trim().slice(0, 200),
      brand: clean(i.brand, 80),
      color: clean(i.color, 40),
      size: clean(i.size, 40),
      sku: clean(i.sku, 60),
      qty: Math.max(1, Math.round(i.qty) || 1),
      unit: i.unit?.trim() || null,
      currency,
      listPrice: p.listPrice,
      discount: p.discount,
      unitPrice: p.unitPrice,
      sellPrice: p.sellPrice,
      supplier: i.supplier?.trim() || null,
      notaDate: i.notaDate ? new Date(i.notaDate) : null,
      notaPhotoKey: input.notaPhotoKey ?? null,
      status: "DRAFT" as const,
      createdById: ctx.userId,
      };
    }),
  });

  const { ip } = await clientMeta();
  await logActivity(
    { ...ctx, ip },
    { action: "create", entity: "RawProduct", entityId: input.batchId, after: { count: items.length } },
  );
  return { ok: true };
}

// Filter kepemilikan: BOSS boleh semua draft, Finance biasa hanya miliknya.
// (Page /finance menampilkan semua draft utk BOSS, jadi mutasi harus sejalan.)
const ownerWhere = (ctx: { activeRole: string; userId: string }) =>
  isSuperRole(ctx.activeRole) ? {} : { createdById: ctx.userId };
const owns = (ctx: { activeRole: string; userId: string }, createdById: string) =>
  isSuperRole(ctx.activeRole) || createdById === ctx.userId;

/** Edit satu kartu DRAFT milik sendiri (BOSS: semua). */
export async function updateRawProduct(id: string, fields: SaveItem): Promise<ActionResult> {
  const ctx = await requireFinance();
  const p = await prisma.rawProduct.findUnique({ where: { id } });
  if (!p || !owns(ctx, p.createdById)) return { ok: false, message: "Tidak ditemukan." };
  if (p.status !== "DRAFT") return { ok: false, message: "Hanya draft bisa diedit." };
  const pc = priceCols(fields, p.currency);
  await prisma.rawProduct.update({
    where: { id },
    data: {
      name: fields.name.trim().slice(0, 200),
      brand: clean(fields.brand, 80),
      color: clean(fields.color, 40),
      size: clean(fields.size, 40),
      sku: clean(fields.sku, 60),
      qty: Math.max(1, Math.round(fields.qty) || 1),
      unit: fields.unit?.trim() || null,
      listPrice: pc.listPrice,
      discount: pc.discount,
      unitPrice: pc.unitPrice,
      sellPrice: pc.sellPrice,
      supplier: fields.supplier?.trim() || null,
      notaDate: fields.notaDate ? new Date(fields.notaDate) : null,
    },
  });
  return { ok: true };
}

/** Hapus kartu DRAFT milik sendiri. */
export async function deleteRawProduct(id: string): Promise<ActionResult> {
  const ctx = await requireFinance();
  const p = await prisma.rawProduct.findUnique({ where: { id } });
  if (!p || !owns(ctx, p.createdById)) return { ok: false, message: "Tidak ditemukan." };
  // Non-BOSS cuma boleh hapus draft; BOSS boleh hapus riwayat (QC/stok/ditolak).
  if (p.status !== "DRAFT" && !isSuperRole(ctx.activeRole)) return { ok: false, message: "Hanya draft bisa dihapus." };
  await prisma.rawProduct.delete({ where: { id } });
  return { ok: true };
}

/** BOSS: hapus semua item Riwayat (status QC/STOCK/REJECTED). */
export async function deleteAllHistory(): Promise<ActionResult> {
  const ctx = await requireFinance();
  if (!isSuperRole(ctx.activeRole)) return { ok: false, message: "Hanya Direksi/Admin." };
  const r = await prisma.rawProduct.deleteMany({ where: { status: { not: "DRAFT" } } });
  if (r.count === 0) return { ok: false, message: "Tidak ada riwayat." };
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "delete", entity: "RawProduct", entityId: `history:${r.count}` });
  return { ok: true };
}

/** Simpan banyak kartu DRAFT milik sendiri sekaligus. */
export async function saveRawItems(items: Array<SaveItem & { id: string }>): Promise<ActionResult> {
  const ctx = await requireFinance();
  const own = await prisma.rawProduct.findMany({
    where: { id: { in: items.map((i) => i.id) }, ...ownerWhere(ctx), status: "DRAFT" },
    select: { id: true, currency: true },
  });
  const allowed = new Map(own.map((o) => [o.id, o.currency]));
  await prisma.$transaction(
    items
      .filter((i) => allowed.has(i.id))
      .map((i) => {
        const p = priceCols(i, allowed.get(i.id)!);
        return prisma.rawProduct.update({
          where: { id: i.id },
          data: {
            name: i.name.trim().slice(0, 200),
            brand: clean(i.brand, 80),
            color: clean(i.color, 40),
            size: clean(i.size, 40),
            sku: clean(i.sku, 60),
            qty: Math.max(1, Math.round(i.qty) || 1),
            unit: i.unit?.trim() || null,
            listPrice: p.listPrice,
            discount: p.discount,
            unitPrice: p.unitPrice,
            sellPrice: p.sellPrice,
            supplier: i.supplier?.trim() || null,
            notaDate: i.notaDate ? new Date(i.notaDate) : null,
          },
        });
      }),
  );
  return { ok: true };
}

/** Hapus seluruh kartu DRAFT dalam satu batch milik sendiri. */
export async function deleteBatch(batchId: string): Promise<ActionResult> {
  const ctx = await requireFinance();
  const r = await prisma.rawProduct.deleteMany({
    where: { batchId, ...ownerWhere(ctx), status: "DRAFT" },
  });
  if (r.count === 0) return { ok: false, message: "Tidak ada draft untuk dihapus." };
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "delete", entity: "RawProduct", entityId: batchId });
  return { ok: true };
}

/** Batch selesai dicek Finance (tak ada DRAFT lagi): hasil final ≠ hasil AI → simpan sebagai koreksi
 *  untuk scan brand ini berikutnya; sama → AI sudah benar, sampel dibuang. */
async function learnFromBatch(batchId: string) {
  try {
    const s = await prisma.ocrSample.findUnique({ where: { batchId } });
    if (!s || s.finalRows) return;
    if (await prisma.rawProduct.count({ where: { batchId, status: "DRAFT" } })) return;
    const rows = await prisma.rawProduct.findMany({ where: { batchId } });
    const finalRows = ocrRows(rows.map((r) => ocrRow(r.name, r.qty, r.listPrice, r.listPrice * r.qty - r.discount)));
    if (finalRows === s.aiRows) await prisma.ocrSample.delete({ where: { batchId } });
    else await prisma.ocrSample.update({ where: { batchId }, data: { finalRows } });
  } catch {
    // belajar = bonus, jangan gagalkan kirim QC
  }
}

/** Kirim satu kartu DRAFT milik sendiri ke Quality Control. */
export async function submitItemToQc(id: string): Promise<ActionResult> {
  const ctx = await requireFinance();
  const p = await prisma.rawProduct.findUnique({ where: { id } });
  if (!p || !owns(ctx, p.createdById)) return { ok: false, message: "Tidak ditemukan." };
  if (p.status !== "DRAFT") return { ok: false, message: "Hanya draft bisa dikirim." };
  await prisma.rawProduct.update({ where: { id }, data: { status: "QC" } });
  await learnFromBatch(p.batchId);
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "submit_qc", entity: "RawProduct", entityId: id });
  await notifyBosses({ type: "qc_in", title: `Produk mentah masuk QC: ${p.name}`, link: "/stok/qc" });
  return { ok: true };
}

/** Kirim seluruh batch DRAFT ke Quality Control (Stock Room). */
export async function submitBatchToQc(batchId: string): Promise<ActionResult> {
  const ctx = await requireFinance();
  const r = await prisma.rawProduct.updateMany({
    where: { batchId, ...ownerWhere(ctx), status: "DRAFT" },
    data: { status: "QC" },
  });
  if (r.count === 0) return { ok: false, message: "Tidak ada draft untuk dikirim." };
  await learnFromBatch(batchId);
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "submit_qc", entity: "RawProduct", entityId: batchId });
  await notifyBosses({ type: "qc_in", title: `${r.count} produk mentah masuk QC`, link: "/stok/qc" });
  return { ok: true };
}

/** Keputusan QC oleh Stock Room: lolos → STOCK (qty = total lolos), tolak → REJECTED. */
export type QcEdits = {
  name?: string;
  color?: string | null;
  size?: string | null;
  sku?: string | null;
  qty?: number;
  unit?: string | null;
  sellPrice?: number;
  supplier?: string | null;
  brand?: string | null;
  cat?: string | null; // kategori media (sepatu/raket/...) → MediaItem.cat
};

export async function qcDecision(
  id: string,
  decision: "STOCK" | "REJECTED",
  edits?: QcEdits,
  photo?: { base64: string; mime?: string },
): Promise<ActionResult> {
  const ctx = await requireStock();
  const p = await prisma.rawProduct.findUnique({ where: { id } });
  if (!p) return { ok: false, message: "Tidak ditemukan." };
  if (p.status !== "QC") return { ok: false, message: "Item tidak dalam antrean QC." };
  if (decision === "STOCK" && !clean(edits?.sku, 60)) return { ok: false, message: "SKU barcode wajib diisi/scan." };
  if (decision === "STOCK" && !photo?.base64) return { ok: false, message: "Ambil foto dokumentasi produk dulu sebelum loloskan." };

  // Foto dokumentasi QC → storage (wajib saat loloskan).
  let qcPhotoKey: string | null = null;
  if (decision === "STOCK" && photo?.base64) {
    const mime = photo.mime || "image/jpeg";
    const key = makeKey("qc", mime.includes("png") ? "png" : "jpg");
    try {
      await putObject(key, Buffer.from(photo.base64, "base64"), mime);
      qcPhotoKey = key;
    } catch {
      return { ok: false, message: "Gagal simpan foto QC. Coba lagi." };
    }
  }

  // QC boleh ubah semua, termasuk merek.
  const data =
    decision === "STOCK"
      ? {
          status: "STOCK" as const,
          qcById: ctx.userId,
          qcAt: new Date(),
          qcPhotoKey,
          name: clean(edits?.name, 200) ?? p.name,
          brand: clean(edits?.brand, 60) ?? p.brand,
          color: clean(edits?.color, 40),
          size: clean(edits?.size, 40),
          sku: clean(edits?.sku, 60),
          unit: edits?.unit?.trim() || null,
          sellPrice: edits?.sellPrice != null ? Math.max(0, Math.round(edits.sellPrice)) : p.sellPrice,
          supplier: edits?.supplier?.trim() || null,
          qty: Math.max(1, Math.round(edits?.qty ?? p.qty) || 1),
        }
      : { status: "REJECTED" as const, qcById: ctx.userId, qcAt: new Date() };
  await prisma.rawProduct.update({ where: { id }, data });
  // Produk lolos QC otomatis masuk ke daftar barang media (konten). Media set kategori + tier lalu jadwalkan.
  if (decision === "STOCK") {
    const existed = await prisma.mediaItem.findUnique({ where: { sourceRawId: id }, select: { id: true } });
    const mi = await prisma.mediaItem.upsert({
      where: { sourceRawId: id },
      update: {}, // sudah ada: jangan timpa editan media
      create: {
        name: clean(edits?.name, 200) ?? p.name,
        color: clean(edits?.color, 40),
        qty: Math.max(1, Math.round(edits?.qty ?? p.qty) || 1),
        arrived: dateKeyWIB(new Date()),
        photoKey: qcPhotoKey, // foto dokumentasi QC jadi foto barang media
        cat: edits?.cat && edits.cat in CATS ? edits.cat : null,
        sourceRawId: id,
        createdById: ctx.userId,
      },
    });
    if (!existed) await queueNewItem(mi); // notifikasi Barang masuk ke anggota Studio
  }
  const { ip } = await clientMeta();
  await logActivity(
    { ...ctx, ip },
    { action: decision === "STOCK" ? "qc_pass" : "qc_reject", entity: "RawProduct", entityId: id },
  );
  await notifyBosses(
    decision === "STOCK"
      ? { type: "qc_pass", title: `Produk lolos QC → Stok: ${p.name}`, link: "/stok" }
      : { type: "qc_reject", title: `Produk ditolak QC: ${p.name}`, link: "/stok/qc" },
  );
  return { ok: true };
}

/** Tambah 1 baris (produk / ukuran baru) ke batch draft yang sudah ada. Kembalikan id barunya. */
export async function addRawItem(batchId: string, item: SaveItem): Promise<ActionResult & { id?: string }> {
  const ctx = await requireFinance();
  const ref = await prisma.rawProduct.findFirst({ where: { batchId, status: "DRAFT", ...ownerWhere(ctx) }, select: { currency: true, notaPhotoKey: true } });
  if (!ref) return { ok: false, message: "Batch draft tidak ditemukan." };
  const currency = currencyOf(ref.currency);
  const p = priceCols(item, currency);
  const row = await prisma.rawProduct.create({
    data: {
      batchId,
      name: item.name.trim().slice(0, 200) || "Produk baru",
      brand: clean(item.brand, 80),
      color: clean(item.color, 40),
      size: clean(item.size, 40),
      sku: clean(item.sku, 60),
      qty: Math.max(1, Math.round(item.qty) || 1),
      unit: item.unit?.trim() || null,
      currency,
      listPrice: p.listPrice,
      discount: p.discount,
      unitPrice: p.unitPrice,
      sellPrice: p.sellPrice,
      supplier: item.supplier?.trim() || null,
      notaDate: item.notaDate ? new Date(item.notaDate) : null,
      notaPhotoKey: ref.notaPhotoKey,
      status: "DRAFT",
      createdById: ctx.userId,
    },
    select: { id: true },
  });
  return { ok: true, id: row.id };
}

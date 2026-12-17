"use server";

import ExcelJS from "exceljs";
import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireMenu } from "@/server/auth/akses";
import { clientMeta } from "@/server/request-meta";
import { logActivity } from "@/server/activity-log";
import { bacaDaftarBarang, petakanHarga, type Sel } from "@/lib/pos-harga";
import { skuDari } from "@/server/pos-catalog";
import { simpanHargaToko } from "@/server/pos-harga";

const sel = (v: ExcelJS.CellValue): Sel =>
  v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "object" ? ("result" in v ? ((v.result as Sel) ?? null) : "richText" in v ? v.richText.map((x) => x.text).join("") : "text" in v ? String(v.text) : null) : (v as Sel);

/** Upload ekspor "Barang & Jasa" Accurate (boleh beberapa file; Accurate membatasi 1.000 barang per file) → harga toko kasir. */
export async function imporHargaPos(form: FormData): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireMenu("pos");
  const files = form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { ok: false, message: "Pilih file .xlsx ekspor Barang & Jasa dari Accurate." };
  const list = [];
  for (const f of files) {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load((await f.arrayBuffer()) as ArrayBuffer);
    } catch {
      return { ok: false, message: `${f.name}: bukan file Excel (.xlsx).` };
    }
    const rows: Sel[][] = [];
    wb.worksheets[0]?.eachRow({ includeEmpty: true }, (r) => {
      const v = r.values as ExcelJS.CellValue[];
      rows.push(Array.from({ length: v.length }, (_, i) => sel(v[i])));
    });
    const b = bacaDaftarBarang(rows);
    if (!b.length) return { ok: false, message: `${f.name}: kolom "Kode Barang" / "Def. Hrg. Jual Satuan #1" tidak ditemukan.` };
    list.push(...b);
  }
  const [items, hpp] = await Promise.all([
    prisma.marketplaceItem.findMany({ where: { deletedAt: null }, select: { platform: true, itemId: true, modelId: true, sku: true, localSku: true } }),
    prisma.akHpp.findMany({ where: { status: "OK" }, select: { sku: true, kodeAcc: true } }),
  ]);
  const hubSku = new Set(items.map((i) => skuDari(i).trim().toLowerCase()).filter(Boolean));
  const harga = petakanHarga(list, hubSku, new Map(hpp.map((h) => [h.kodeAcc, h.sku])));
  const n = Object.keys(harga).length;
  await simpanHargaToko({ per: new Date().toISOString(), oleh: ctx.userId, n, harga });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "pos_harga_toko", entity: "AkSetting", entityId: "pos:harga", after: { file: files.length, barangAccurate: list.length, cocok: n } });
  revalidatePath("/channel/pos/produk");
  return { ok: true, message: `${list.length} barang Accurate dibaca, ${n} cocok ke SKU Hub. Kasir memakai harga ini mulai sekarang.` };
}

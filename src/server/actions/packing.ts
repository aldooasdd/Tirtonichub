"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireSalesInput, requireOnlineSales } from "@/server/auth/rbac";
import { makeKey, putObject } from "@/server/storage";
import { notifyRole } from "@/server/notify";
import { tandaiCek, type Cek } from "@/lib/packing";

type Res = { ok: boolean; message?: string };

const nama = async (id: string) => (await prisma.user.findUnique({ where: { id }, select: { fullName: true } }))?.fullName ?? "-";

/** Upload satu foto packing (sudah dikompres di browser). Return key storage. */
export async function uploadPackingPhoto(imageBase64: string): Promise<{ ok: boolean; key?: string; message?: string }> {
  await requireSalesInput();
  if (!imageBase64) return { ok: false, message: "Foto kosong." };
  const key = makeKey("packing", "jpg");
  try {
    await putObject(key, Buffer.from(imageBase64, "base64"), "image/jpeg");
  } catch {
    return { ok: false, message: "Gagal simpan foto." };
  }
  return { ok: true, key };
}

/** Sales kirim rekap foto packing ke Order Specialist. */
export async function kirimPacking(photoKeys: string[], note: string): Promise<Res> {
  const ctx = await requireSalesInput();
  const keys = photoKeys.filter((k) => k.startsWith("packing/"));
  if (!keys.length) return { ok: false, message: "Minimal 1 foto." };
  await prisma.packingReport.create({
    data: { createdById: ctx.userId, createdBy: await nama(ctx.userId), branchId: ctx.branchId, photoKeys: keys, note: note.trim() || null },
  });
  await notifyRole("ORDER_SPECIALIST", { type: "packing", title: `Rekap foto packing baru (${keys.length} foto)`, link: "/penjualan-online/packing" }).catch(() => null);
  revalidatePath("/sales/packing");
  return { ok: true };
}

/** Order Specialist centang/batal centang satu foto (crosscheck). Tersimpan di PackingReport.cek. */
export async function cekPacking(id: string, key: string, checked: boolean): Promise<Res> {
  const ctx = await requireOnlineSales();
  const by = await nama(ctx.userId);
  // ponytail: baca-ubah-tulis tanpa kunci; dua OS mencentang foto beda di detik yang sama bisa saling timpa — pakai transaksi bila terjadi.
  const r = await prisma.packingReport.findUnique({ where: { id }, select: { cek: true, photoKeys: true } });
  if (!r || !r.photoKeys.includes(key)) return { ok: false, message: "Foto tidak ditemukan." };
  await prisma.packingReport.update({ where: { id }, data: { cek: tandaiCek(r.cek as Cek, key, checked, by, new Date()) } });
  revalidatePath("/penjualan-online/packing");
  return { ok: true };
}

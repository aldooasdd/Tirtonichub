"use server";

import { prisma } from "@/server/db";
import { requireCashoutInput, requireFinance } from "@/server/auth/rbac";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import { makeKey, putObject } from "@/server/storage";
import { notifyBosses, notifyRole } from "@/server/notify";
import { parseSalesNotaViaN8n } from "@/server/n8n-sales";
import { parseWIB } from "@/lib/datetime";
import { isCashoutSource } from "@/lib/cashout-source";
import { rekeningBayar } from "@/server/akuntansi";

const sumberOk = async (s: string) => isCashoutSource(s) && (!s.startsWith("AKUN:") || (await rekeningBayar()).some((r) => `AKUN:${r.kode}` === s));

export type ActionResult = { ok: boolean; message?: string };

type SaveInput = {
  amount: number;
  description: string;
  spentAt?: string | null; // ISO; kosong → sekarang
  category?: string | null;
  source?: string | null; // KASIR | MANDIRI | BCA | BRI
  branchId?: string | null; // cabang yang mengeluarkan uang; kosong → cabang user
  photoKey?: string | null; // foto nota hasil scan (sudah diupload)
  imageBase64?: string | null; // atau foto mentah (diupload saat simpan)
  mimeType?: string | null;
};

export type CashoutScan = {
  ok: boolean;
  message?: string;
  photoKey?: string;
  parsed?: { amount: number; description: string; spentAt: string | null };
  ocr?: boolean; // true bila n8n mengisi
};

const rupiah = (n: number) => new Intl.NumberFormat("id-ID").format(n);

/** Scan foto nota pembelian via OCR (sama seperti nota penjualan). Belum simpan DB (diedit dulu). */
export async function scanCashoutNota(imageBase64: string, mimeType: string): Promise<CashoutScan> {
  await requireCashoutInput();
  if (!imageBase64) return { ok: false, message: "Foto nota kosong." };

  const key = makeKey("cashout-nota", mimeType.includes("png") ? "png" : "jpg");
  try {
    await putObject(key, Buffer.from(imageBase64, "base64"), mimeType || "image/jpeg");
  } catch {
    return { ok: false, message: "Gagal simpan foto nota." };
  }

  const parsed = await parseSalesNotaViaN8n(imageBase64, mimeType);
  const amount = parsed ? parsed.grandTotal || parsed.total || 0 : 0;
  const description = parsed
    ? parsed.items
        .filter((i) => i.name?.trim())
        .map((i) => (i.qty > 1 ? `${i.name} x${i.qty}` : i.name))
        .join(", ")
        .slice(0, 500)
    : "";
  return { ok: true, photoKey: key, parsed: { amount, description, spentAt: parsed?.soldAt ?? null }, ocr: parsed !== null };
}

/** Sales: input pengeluaran/pembelian → perlu ACC Kepala Cabang cabangnya, lalu masuk Finance. */
export async function saveCashout(input: SaveInput): Promise<ActionResult> {
  const ctx = await requireCashoutInput();
  const amount = Math.max(0, Math.round(input.amount) || 0);
  const description = input.description?.trim();
  const category = input.category?.trim();
  if (!category) return { ok: false, message: "Pilih jenis pembelian." };
  if (amount <= 0) return { ok: false, message: "Jumlah harus lebih dari 0." };
  if (!description) return { ok: false, message: "Keterangan wajib diisi." };

  const source = input.source ?? "KASIR";
  if (!(await sumberOk(source))) return { ok: false, message: "Pilih sumber uang." };
  // Cabang yang mengeluarkan uang: pilihan di form, default cabang user pengirim.
  const branchId = input.branchId || ctx.branchId || null;
  const br = branchId ? await prisma.branch.findUnique({ where: { id: branchId }, select: { id: true, name: true } }) : null;
  if (branchId && !br) return { ok: false, message: "Cabang tidak ditemukan." };
  if (source === "KASIR" && !br) return { ok: false, message: "Pilih cabang kasir yang mengeluarkan uang." };

  let photoKey: string | null = input.photoKey ?? null;
  if (!photoKey && input.imageBase64) {
    photoKey = makeKey("cashout-nota", (input.mimeType ?? "").includes("png") ? "png" : "jpg");
    try {
      await putObject(photoKey, Buffer.from(input.imageBase64, "base64"), input.mimeType || "image/jpeg");
    } catch {
      return { ok: false, message: "Gagal simpan foto nota." };
    }
  }

  const spentAt = input.spentAt && !Number.isNaN(Date.parse(input.spentAt)) ? parseWIB(input.spentAt) : new Date();

  const row = await prisma.cashout.create({
    data: {
      spentAt,
      amount,
      description: description.slice(0, 500),
      category: input.category?.trim()?.slice(0, 60) || null,
      branchId: br?.id ?? null,
      branchName: br?.name ?? null,
      source,
      photoKey,
      createdById: ctx.userId,
      // Langsung masuk rekap Finance tanpa approval.
      approvedAt: new Date(),
      approvedById: ctx.userId,
    },
  });

  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "cashout_input", entity: "Cashout", entityId: row.id });
  await notifyRole("FINANCE", {
    type: "cashout_input",
    title: `Pengeluaran masuk rekap: Rp ${rupiah(amount)}`,
    link: "/finance/pembelian",
  });
  return { ok: true };
}

/** Finance/Boss/Admin: setujui pengeluaran → masuk rekap pembelian Finance. */
export async function approveCashout(id: string): Promise<ActionResult> {
  const ctx = await requireFinance();
  if (!id) return { ok: false, message: "ID kosong." };
  const row = await prisma.cashout.findUnique({
    where: { id },
    select: { id: true, branchId: true, approvedAt: true, amount: true },
  });
  if (!row) return { ok: false, message: "Tidak ditemukan." };
  if (row.approvedAt) return { ok: false, message: "Sudah disetujui." };

  await prisma.cashout.update({ where: { id }, data: { approvedAt: new Date(), approvedById: ctx.userId } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "cashout_approve", entity: "Cashout", entityId: id });
  await notifyBosses({ type: "cashout", title: `Pengeluaran disetujui cabang: Rp ${rupiah(row.amount)}`, link: "/finance/pembelian" });
  return { ok: true };
}

/** Finance/Boss/Admin: tandai/untandai pembelian sudah dicek (checklist tersimpan). */
export async function toggleCashoutChecked(id: string, checked: boolean): Promise<ActionResult> {
  const ctx = await requireFinance();
  if (!id) return { ok: false, message: "ID kosong." };
  const row = await prisma.cashout.findUnique({ where: { id }, select: { id: true } });
  if (!row) return { ok: false, message: "Tidak ditemukan." };
  await prisma.cashout.update({
    where: { id },
    data: checked ? { checkedAt: new Date(), checkedById: ctx.userId } : { checkedAt: null, checkedById: null },
  });
  return { ok: true };
}

/** Finance/Boss/Admin: koreksi data pembelian di Rekap Pembelian. */
export async function updateCashout(
  id: string,
  input: { spentAt: string; category: string; branchId: string | null; description: string; amount: number; source?: string },
): Promise<ActionResult> {
  const ctx = await requireFinance();
  const before = await prisma.cashout.findUnique({ where: { id } });
  if (!before) return { ok: false, message: "Tidak ditemukan." };
  const amount = Math.max(0, Math.round(input.amount) || 0);
  const description = input.description?.trim();
  if (amount <= 0) return { ok: false, message: "Jumlah harus lebih dari 0." };
  if (!description) return { ok: false, message: "Keterangan wajib diisi." };
  if (!input.spentAt || Number.isNaN(Date.parse(input.spentAt))) return { ok: false, message: "Tanggal tidak valid." };
  const br = input.branchId
    ? await prisma.branch.findUnique({ where: { id: input.branchId }, select: { id: true, name: true } })
    : null;
  if (input.branchId && !br) return { ok: false, message: "Cabang tidak ditemukan." };
  if (input.source && input.source !== before.source && !(await sumberOk(input.source))) return { ok: false, message: "Sumber uang tidak dikenal." };

  const after = await prisma.cashout.update({
    where: { id },
    data: {
      spentAt: parseWIB(input.spentAt),
      category: input.category?.trim().slice(0, 60) || null,
      branchId: br?.id ?? null,
      branchName: br?.name ?? null,
      description: description.slice(0, 500),
      amount,
      ...(input.source ? { source: input.source } : {}),
    },
  });
  const { ip } = await clientMeta();
  await logActivity(
    { ...ctx, ip },
    {
      action: "cashout_edit",
      entity: "Cashout",
      entityId: id,
      before: { spentAt: before.spentAt.toISOString(), category: before.category, branchName: before.branchName, source: before.source, description: before.description, amount: before.amount },
      after: { spentAt: after.spentAt.toISOString(), category: after.category, branchName: after.branchName, source: after.source, description: after.description, amount: after.amount },
    },
  );
  return { ok: true };
}

/** Finance/Boss/Admin: hapus pembelian dari Rekap Pembelian (data lama dicatat di log aktivitas). */
export async function deleteCashout(id: string): Promise<ActionResult> {
  const ctx = await requireFinance();
  const row = id ? await prisma.cashout.findUnique({ where: { id } }) : null;
  if (!row) return { ok: false, message: "Tidak ditemukan." };
  await prisma.cashout.delete({ where: { id } });
  const { ip } = await clientMeta();
  await logActivity(
    { ...ctx, ip },
    {
      action: "cashout_delete",
      entity: "Cashout",
      entityId: id,
      before: { spentAt: row.spentAt.toISOString(), category: row.category, branchName: row.branchName, description: row.description, amount: row.amount, photoKey: row.photoKey },
    },
  );
  return { ok: true };
}

/** Finance/Boss/Admin: tolak pengeluaran (hapus). */
export async function rejectCashout(id: string): Promise<ActionResult> {
  const ctx = await requireFinance();
  if (!id) return { ok: false, message: "ID kosong." };
  const row = await prisma.cashout.findUnique({ where: { id }, select: { id: true, approvedAt: true } });
  if (!row) return { ok: false, message: "Tidak ditemukan." };
  if (row.approvedAt) return { ok: false, message: "Sudah disetujui, tak bisa ditolak." };

  await prisma.cashout.delete({ where: { id } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "cashout_reject", entity: "Cashout", entityId: id });
  return { ok: true };
}

"use server";

import { revalidatePath } from "next/cache";
import { requireWms } from "@/server/auth/rbac";
import { catatGerak, ulangGerak } from "@/server/stok-gerak";
import { prisma } from "@/server/db";
import { bacaKode, lupakanKatalog, type HasilScan } from "@/server/wms";
import { gabungSku, nomorDok, statusTerima } from "@/lib/wms";
import { notifyBosses, notifyRole } from "@/server/notify";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";

/** Kartu Stok: ulangi sinkron gerak yang gagal ke Shopee/Tokopedia. */
export async function ulangSinkron(fd: FormData): Promise<void> {
  const ctx = await requireWms();
  const id = String(fd.get("id") ?? "");
  const r = await ulangGerak(id);
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_ulang_sinkron", entity: "StokGerak", entityId: id, after: r });
  revalidatePath("/wms/kartu-stok");
}

// --- Scan (dipakai semua layar WMS) ---
export async function wmsScan(code: string): Promise<HasilScan> {
  await requireWms();
  return bacaKode(code);
}

// --- Transfer antar cabang ---
type BarisTrf = { sku: string; nama: string; qty: number };
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Gagal.");

async function nomorBaru(prefix: string, hitung: (awal: string) => Promise<number>) {
  const awal = nomorDok(prefix, new Date(), 0).slice(0, -3);
  return nomorDok(prefix, new Date(), (await hitung(awal)) + 1);
}

/** Buat transfer (draft) atau langsung kirim. */
export async function buatTransfer(input: { dariId: string; keId: string; catatan: string; items: BarisTrf[]; kirim: boolean }): Promise<{ ok: boolean; message: string; id?: string }> {
  const ctx = await requireWms();
  const items = gabungSku(input.items.filter((i) => i.sku.trim()));
  if (!input.dariId || !input.keId || input.dariId === input.keId) return { ok: false, message: "Pilih cabang asal dan tujuan yang berbeda." };
  if (!items.length) return { ok: false, message: "Belum ada barang." };
  if (items.some((i) => !Number.isInteger(i.qty) || i.qty < 1 || i.qty > 9999)) return { ok: false, message: "Jumlah harus angka bulat 1–9999." };
  let id = "";
  for (let coba = 0; coba < 3 && !id; coba++) {
    const no = await nomorBaru("TRF", (awal) => prisma.transfer.count({ where: { no: { startsWith: awal } } }));
    try {
      id = (
        await prisma.transfer.create({
          data: { no, dariId: input.dariId, keId: input.keId, catatan: input.catatan.trim() || null, dibuatBy: ctx.userId, items: { create: items.map((i) => ({ sku: i.sku, nama: i.nama, qtyKirim: i.qty })) } },
        })
      ).id;
    } catch {
      /* nomor bentrok → ulang */
    }
  }
  if (!id) return { ok: false, message: "Gagal membuat nomor transfer, coba lagi." };
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_transfer_buat", entity: "Transfer", entityId: id, after: { ...input } });
  if (input.kirim) {
    const r = await kirimInternal(id, ctx.userId);
    return { ...r, id };
  }
  revalidatePath("/wms/transfer");
  return { ok: true, message: "Draft transfer tersimpan.", id };
}

async function kirimInternal(id: string, userId: string): Promise<{ ok: boolean; message: string }> {
  // status dikunci dulu supaya klik ganda tidak memotong stok dua kali
  const kunci = await prisma.transfer.updateMany({ where: { id, status: "DRAFT" }, data: { status: "DIKIRIM", dikirimBy: userId, dikirimAt: new Date() } });
  if (!kunci.count) return { ok: false, message: "Transfer sudah dikirim / dibatalkan." };
  const t = await prisma.transfer.findUniqueOrThrow({ where: { id }, include: { items: true } });
  const gagal: string[] = [];
  for (const i of t.items) {
    const r = await catatGerak({ sku: i.sku, nama: i.nama, branchId: t.dariId, jenis: "TRANSFER_KELUAR", qty: -i.qtyKirim, refType: "TRANSFER", refId: t.no, userId });
    if (!r.ok) gagal.push(i.nama);
  }
  lupakanKatalog();
  revalidatePath("/wms/transfer");
  revalidatePath("/wms/kartu-stok");
  return { ok: !gagal.length, message: gagal.length ? `Terkirim, tapi stok ${gagal.length} barang gagal dipotong di marketplace (${gagal.join(", ")}). Ulangi dari Kartu Stok.` : `Transfer ${t.no} dikirim. Stok cabang asal sudah dipotong.` };
}

export async function kirimTransfer(id: string) {
  const ctx = await requireWms();
  try {
    return await kirimInternal(id, ctx.userId);
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function batalTransfer(id: string) {
  const ctx = await requireWms();
  const r = await prisma.transfer.updateMany({ where: { id, status: "DRAFT" }, data: { status: "BATAL" } });
  const { ip } = await clientMeta();
  if (r.count) await logActivity({ ...ctx, ip }, { action: "wms_transfer_batal", entity: "Transfer", entityId: id });
  revalidatePath("/wms/transfer");
  return { ok: !!r.count, message: r.count ? "Transfer dibatalkan." : "Hanya draft yang bisa dibatalkan." };
}

/** Terima di cabang tujuan: qty diterima per baris → stok tujuan + (TRANSFER_MASUK). Selisih → notif Boss & WMS. */
export async function terimaTransfer(id: string, terima: Record<string, number>) {
  const ctx = await requireWms();
  const t0 = await prisma.transfer.findUnique({ where: { id }, include: { items: true } });
  if (!t0 || t0.status !== "DIKIRIM") return { ok: false, message: "Transfer ini tidak sedang menunggu diterima." };
  if (Object.values(terima).some((q) => !Number.isInteger(q) || q < 0 || q > 9999)) return { ok: false, message: "Jumlah diterima harus angka bulat 0–9999." };
  const items = t0.items.map((i) => ({ ...i, qtyTerima: terima[i.id] ?? 0 }));
  const status = statusTerima(items);
  const kunci = await prisma.transfer.updateMany({ where: { id, status: "DIKIRIM" }, data: { status, diterimaBy: ctx.userId, diterimaAt: new Date() } });
  if (!kunci.count) return { ok: false, message: "Transfer sudah diterima." };
  const gagal: string[] = [];
  for (const i of items) {
    await prisma.transferItem.update({ where: { id: i.id }, data: { qtyTerima: i.qtyTerima } });
    if (!i.qtyTerima) continue;
    const r = await catatGerak({ sku: i.sku, nama: i.nama, branchId: t0.keId, jenis: "TRANSFER_MASUK", qty: i.qtyTerima, refType: "TRANSFER", refId: t0.no, userId: ctx.userId });
    if (!r.ok) gagal.push(i.nama);
  }
  if (status === "SELISIH") {
    const beda = items.filter((i) => i.qtyKirim !== i.qtyTerima).map((i) => `${i.nama}: kirim ${i.qtyKirim}, terima ${i.qtyTerima}`).join("\n");
    const n = { type: "wms_transfer_selisih", title: `Transfer ${t0.no} selisih`, body: beda.slice(0, 900), link: `/wms/transfer/${id}` };
    await Promise.all([notifyBosses(n), notifyRole("WMS", n)]).catch(() => {});
  }
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_transfer_terima", entity: "Transfer", entityId: id, after: { status, terima } });
  lupakanKatalog();
  revalidatePath("/wms/transfer");
  revalidatePath(`/wms/transfer/${id}`);
  return {
    ok: !gagal.length,
    message: `${status === "SELISIH" ? "Diterima dengan SELISIH — Boss & WMS diberi tahu." : "Diterima lengkap."}${gagal.length ? ` Stok ${gagal.length} barang gagal ditambah di marketplace, ulangi dari Kartu Stok.` : ""}`,
  };
}

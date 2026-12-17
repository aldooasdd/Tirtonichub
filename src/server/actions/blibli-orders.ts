"use server";

import { prisma } from "@/server/db";
import { requireMenu } from "@/server/auth/akses";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import { blibliBuatPaket, blibliChatUrl, blibliLabel } from "@/server/marketplace/blibli";

type Res<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; message: string };
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Gagal.");

async function order(id: string) {
  const o = await prisma.marketplaceOrder.findUnique({ where: { id } });
  if (!o || o.platform !== "BLIBLI") throw new Error("Pesanan Blibli tidak ditemukan.");
  return o;
}

/** Atur kirim Blibli: buat paket (gabung item yang boleh digabung). */
export async function blibliAturKirim(id: string): Promise<Res> {
  const c = await requireMenu("pesanan");
  try {
    const o = await order(id);
    if (o.packageId) return { ok: true, message: "Paket sudah ada." };
    const ids = ((o.items as { id?: string | null }[] | null) ?? []).flatMap((i) => (i.id ? [i.id] : []));
    if (!ids.length) throw new Error("Nomor order item Blibli tidak ada. Sinkron ulang dulu.");
    const packageId = await blibliBuatPaket(ids);
    await prisma.marketplaceOrder.update({ where: { id }, data: { packageId, status: "PROCESSED" } });
    const { ip } = await clientMeta();
    await logActivity({ ...c, ip }, { action: "blibli_atur_kirim", entity: "MarketplaceOrder", entityId: id, after: { packageId } as never });
    return { ok: true, message: "Paket dibuat. Label bisa dicetak." };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

/** Label PDF (base64). */
export async function blibliLabelPdf(id: string): Promise<Res<string>> {
  await requireMenu("pesanan");
  try {
    const o = await order(id);
    if (!o.packageId) throw new Error("Paket belum ada. Klik Atur kirim dulu.");
    return { ok: true, data: Buffer.from(await blibliLabel(o.packageId)).toString("base64") };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

/** Inbox: URL iframe chat Blibli (token sekali pakai, dibuat di server). */
export async function blibliChat(): Promise<Res<string>> {
  await requireMenu("inbox", "view");
  try {
    return { ok: true, data: await blibliChatUrl() };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

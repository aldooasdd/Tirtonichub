"use server";

import { revalidatePath } from "next/cache";
import { requireMenu } from "@/server/auth/akses";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import { webChatOrders, webSetujuiTransfer, webTolakTransfer } from "@/server/marketplace/website";
import { kirimOtomatis, resetCek } from "@/server/chat-order";

type Res = { ok: boolean; message?: string };
const err = (e: unknown) => (e instanceof Error ? e.message : "Gagal.");

/** Finance/Owner: transfer cocok → pesanan LUNAS di tirtonic.com (pesan "dibayar" dikirim job otomatis). */
export async function setujuiTransfer(kode: string, bank: string): Promise<Res> {
  const ctx = await requireMenu("cek-transfer");
  try {
    await webSetujuiTransfer(kode, bank ? `Transfer ${bank}` : "Transfer bank");
    await (await import("@/server/afiliasi")).komisiMasuk(kode).catch((e) => console.error("[afiliasi] komisi", e));
  } catch (e) {
    return { ok: false, message: err(e) };
  }
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "cek_transfer_setuju", entity: "TirtonicCom", entityId: kode, after: { bank } });
  revalidatePath("/channel/cek-transfer");
  return { ok: true, message: "Disetujui — pesanan lunas." };
}

export async function tolakTransfer(kode: string, alasan: string): Promise<Res> {
  const ctx = await requireMenu("cek-transfer");
  if (!alasan.trim()) return { ok: false, message: "Isi alasan penolakan." };
  try {
    await webTolakTransfer(kode, alasan);
  } catch (e) {
    return { ok: false, message: err(e) };
  }
  await resetCek(kode);
  const o = (await webChatOrders().catch(() => [])).find((x) => x.kode === kode);
  if (o) await kirimOtomatis(o, "ditolak");
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "cek_transfer_tolak", entity: "TirtonicCom", entityId: kode, after: { alasan } });
  revalidatePath("/channel/cek-transfer");
  return { ok: true, message: "Ditolak — pelanggan diberi tahu lewat chat." };
}

"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireChannel } from "@/server/auth/rbac";
import { isSuperRole } from "@/lib/roles";
import { logActivity } from "@/server/activity-log";
import { webRefund } from "@/server/refund-web";

type Hasil = { ok: boolean; message?: string };

async function jalankan(aksi: string, body: Record<string, string>, hanyaBos = false): Promise<Hasil> {
  const ctx = await requireChannel();
  if (hanyaBos && !ctx.allRoles.some(isSuperRole)) return { ok: false, message: "Hanya Direksi/Admin yang bisa ACC atau menolak refund." };
  const u = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { fullName: true } });
  try {
    await webRefund({ body: { action: aksi, oleh: u?.fullName ?? "Tirtonichub", ...body } });
  } catch (e) {
    revalidatePath("/channel/refund");
    return { ok: false, message: (e as Error).message };
  }
  await logActivity(ctx, { action: `REFUND_${aksi.toUpperCase()}`, entity: "RefundWeb", entityId: body.id ?? body.invoice, after: body }).catch(() => null);
  revalidatePath("/channel/refund");
  return { ok: true };
}

export async function bukaRefund(invoice: string) { return jalankan("buka", { invoice }); }
export async function tutupRefund(invoice: string) { return jalankan("tutup", { invoice }); }
/** ACC bos: refund Midtrans langsung dijalankan (uang keluar) atau masuk antrean transfer manual. */
export async function setujuiRefund(id: string) { return jalankan("setujui", { id }, true); }
export async function tolakRefund(id: string, catatan: string) { return jalankan("tolak", { id, catatan }, true); }
export async function selesaiRefund(id: string, catatan: string) { return jalankan("selesai", { id, catatan }); }

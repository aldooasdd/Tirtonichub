"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireAuth, requireFinance } from "@/server/auth/rbac";
import { dateKeyWIB } from "@/server/attendance/logic";
import { effectiveShiftCode } from "@/server/attendance/shift-schedule";
import { kasirShift } from "@/lib/cash";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";

export type ActionResult = { ok: boolean; message?: string };
type Amounts = { cash: number; mandiri: number; bca: number; bri: number };

const int = (n: unknown) => Math.max(0, Math.round(Number(n) || 0));

/** Shift kasir user hari ini dari jadwal (P/LONG=Pagi, S=Siang). null bila bukan shift toko. */
async function myShift(userId: string, date: Date) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { fullName: true } });
  if (!u) return null;
  return kasirShift(await effectiveShiftCode({ id: userId, fullName: u.fullName }, date));
}

/** Buka saldo kasir (laci + 3 EDC) setelah absen masuk. 1 kasir/hari, dibuka wakil shift pertama (Pagi). */
export async function openCashSession(a: Amounts): Promise<ActionResult> {
  const ctx = await requireAuth();
  if (!ctx.branchId) return { ok: false, message: "Akun tak punya cabang." };
  const date = dateKeyWIB(new Date());
  const shift = await myShift(ctx.userId, date);
  if (shift !== "PAGI") return { ok: false, message: "Hanya wakil shift pertama (Pagi) yang buka kasir." };
  const exists = await prisma.cashSession.findUnique({ where: { branchId_date: { branchId: ctx.branchId, date } } });
  if (exists) return { ok: false, message: "Kasir hari ini sudah dibuka." };
  const { counterBelum } = await import("@/server/mesin-senar");
  const belum = await counterBelum(ctx.branchId);
  if (belum.length) return { ok: false, message: `Foto counter mesin senar dulu: ${belum.map((m) => m.kode).join(", ")}.` };

  await prisma.cashSession.create({
    data: {
      branchId: ctx.branchId,
      date,
      openCash: int(a.cash),
      openMandiri: int(a.mandiri),
      openBca: int(a.bca),
      openBri: int(a.bri),
      openedById: ctx.userId,
    },
  });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "cash_open", entity: "CashSession" });
  revalidatePath("/beranda");
  return { ok: true };
}

/** Tutup saldo kasir (fisik cash + 3 EDC). Ditutup wakil shift terakhir (Siang) saat absen pulang. */
export async function closeCashSession(a: Amounts): Promise<ActionResult> {
  const ctx = await requireAuth();
  if (!ctx.branchId) return { ok: false, message: "Akun tak punya cabang." };
  const date = dateKeyWIB(new Date());
  const shift = await myShift(ctx.userId, date);
  if (shift !== "SIANG") return { ok: false, message: "Hanya wakil shift terakhir (Siang) yang tutup kasir." };
  const sess = await prisma.cashSession.findUnique({ where: { branchId_date: { branchId: ctx.branchId, date } } });
  if (!sess) return { ok: false, message: "Kasir hari ini belum dibuka." };
  if (sess.closedAt) return { ok: false, message: "Saldo kasir sudah ditutup." };

  await prisma.cashSession.update({
    where: { id: sess.id },
    data: {
      closeCash: int(a.cash),
      closeMandiri: int(a.mandiri),
      closeBca: int(a.bca),
      closeBri: int(a.bri),
      closedById: ctx.userId,
      closedAt: new Date(),
    },
  });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "cash_close", entity: "CashSession", entityId: sess.id });
  revalidatePath("/beranda");
  return { ok: true };
}

/** Finance: koreksi saldo buka / tutup kasir (salah input kasir). Tercatat di log aktivitas. */
export async function updateCashSession(id: string, open: Amounts, close: Amounts | null): Promise<ActionResult> {
  const ctx = await requireFinance();
  const sess = await prisma.cashSession.findUnique({ where: { id } });
  if (!sess) return { ok: false, message: "Data kasir tidak ditemukan." };
  if (close && !sess.closedAt) return { ok: false, message: "Kasir belum ditutup; saldo tutup belum bisa diubah." };
  const data = {
    openCash: int(open.cash),
    openMandiri: int(open.mandiri),
    openBca: int(open.bca),
    openBri: int(open.bri),
    ...(close && sess.closedAt ? { closeCash: int(close.cash), closeMandiri: int(close.mandiri), closeBca: int(close.bca), closeBri: int(close.bri) } : {}),
  };
  await prisma.cashSession.update({ where: { id }, data });
  const { ip } = await clientMeta();
  await logActivity(
    { ...ctx, ip },
    {
      action: "cash_session_edit",
      entity: "CashSession",
      entityId: id,
      before: { openCash: sess.openCash, openMandiri: sess.openMandiri, openBca: sess.openBca, openBri: sess.openBri, closeCash: sess.closeCash, closeMandiri: sess.closeMandiri, closeBca: sess.closeBca, closeBri: sess.closeBri },
      after: data,
    },
  );
  revalidatePath("/beranda");
  revalidatePath("/finance/kas");
  return { ok: true };
}

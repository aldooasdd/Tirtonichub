"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireMedia } from "@/server/auth/rbac";
import { mediaAccess } from "@/server/media/auth";
import { cocokkan, kunci, type Beli } from "@/lib/inquiry";

async function wajibFull() {
  const ctx = await requireMedia();
  if (!(await mediaAccess(ctx)).full) throw new Error("Hanya admin penuh.");
  return ctx;
}

/** Cocokkan inquiry yang belum diputuskan dengan nota toko (nomor WA) & order Shopee/Tokopedia (username pembeli).
 *  ponytail: dijalankan saat halaman dibuka, bukan cron — cukup selama data ratusan/hari. */
export async function perbaruiClosing() {
  await wajibFull();
  const kirim = await prisma.inboxKirim.findMany({ where: { closing: null }, select: { id: true, at: true, kanal: true, phone: true, nama: true }, orderBy: { at: "asc" }, take: 3000 });
  if (!kirim.length) return;
  const dari = kirim[0].at;
  const sampai = new Date(Date.now() + 86_400_000);
  const phones = [...new Set(kirim.map((k) => k.phone).filter((x): x is string => !!x))];
  const mpNama = kirim.filter((k) => !k.phone && kunci(k));
  const [nota, order] = await Promise.all([
    phones.length ? prisma.salesReport.findMany({ where: { phone: { in: phones }, soldAt: { gte: dari, lte: sampai } }, select: { id: true, phone: true, soldAt: true, grandTotal: true, total: true } }) : [],
    mpNama.length
      ? prisma.marketplaceOrder.findMany({
          where: { orderedAt: { gte: dari, lte: sampai }, status: { notIn: ["CANCELLED", "UNPAID"] }, OR: mpNama.map((k) => ({ platform: k.kanal, buyer: { equals: k.nama!.trim(), mode: "insensitive" as const } })) },
          select: { platform: true, orderSn: true, buyer: true, orderedAt: true, total: true },
        })
      : [],
  ]);
  const beli: Beli[] = [
    ...nota.map((n) => ({ key: n.phone!, at: n.soldAt, ref: n.id, omzet: n.grandTotal || n.total, sumber: "nota" as const })),
    ...order.map((o) => ({ key: `${o.platform}:${(o.buyer ?? "").trim().toLowerCase()}`, at: o.orderedAt, ref: o.orderSn, omzet: o.total, sumber: "marketplace" as const })),
  ];
  const hasil = cocokkan(kirim, beli, new Date());
  // updateMany + closing:null → tidak menimpa tandaan manual yang masuk bersamaan
  for (const h of hasil) await prisma.inboxKirim.updateMany({ where: { id: h.id, closing: null }, data: { closing: h.closing, sumber: h.sumber, ref: h.ref, omzet: h.omzet, closingAt: h.closingAt } });
}

/** Tombol manual: closing | tidak (menimpa hasil otomatis). */
export async function tandaiInquiry(fd: FormData): Promise<void> {
  await wajibFull();
  const id = String(fd.get("id") ?? "");
  const v = String(fd.get("v") ?? "");
  const omzet = Math.max(0, Math.round(Number(fd.get("omzet") ?? 0))) || null;
  if (v === "closing" || v === "tidak")
    await prisma.inboxKirim.updateMany({ where: { id }, data: { closing: v === "closing", sumber: "manual", ref: null, omzet: v === "closing" ? omzet : null, closingAt: v === "closing" ? new Date() : null } });
  revalidatePath("/e/inquiry");
}

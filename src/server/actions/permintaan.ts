"use server";

import { revalidatePath } from "next/cache";
import { assert, requireAuth } from "@/server/auth/rbac";
import { can } from "@/server/auth/permissions";
import { prisma } from "@/server/db";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import { kabar, namaCabang, nomor } from "@/server/pindah-barang";

type Res = { ok: boolean; message: string };

/** Batal: tim WMS, atau kepala cabang peminta. Beli: tim WMS (stok semua cabang kosong → masuk daftar belanja). */
export async function putusPermintaan(ids: string[], aksi: "BATAL" | "BELI", alasan = ""): Promise<Res> {
  const ctx = await requireAuth();
  const wms = ctx.allRoles.some(can.manageWms);
  const list = await prisma.permintaanBarang.findMany({ where: { id: { in: ids.slice(0, 100) }, status: "DIMINTA", transferId: null } });
  const boleh = list.filter((p) => wms || (aksi === "BATAL" && ctx.allRoles.includes("HEAD_BRANCH") && ctx.branchId === p.branchId));
  assert(boleh.length > 0 || !list.length);
  if (!boleh.length) return { ok: false, message: "Tidak ada permintaan yang bisa diproses." };
  if (aksi === "BATAL" && !alasan.trim()) return { ok: false, message: "Isi alasan batal." };
  await prisma.permintaanBarang.updateMany({ where: { id: { in: boleh.map((p) => p.id) } }, data: { status: aksi, diprosesBy: ctx.userId, catatan: alasan.trim().slice(0, 200) || undefined } });
  const cab = await namaCabang();
  for (const p of boleh) {
    await kabar(await nomor({ ids: [p.dibuatBy] }), aksi === "BATAL"
      ? `Permintaan ${p.nama} ×${p.qty} (${cab(p.branchId)}) dibatalkan: ${alasan.trim()}`
      : `${p.nama} ×${p.qty} sedang kosong di semua cabang — masuk daftar belanja. Kamu dikabari lagi saat dikirim.`);
  }
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: `wms_permintaan_${aksi.toLowerCase()}`, entity: "PermintaanBarang", entityId: boleh.map((p) => p.id).join(",").slice(0, 190), after: { alasan } });
  revalidatePath("/wms/permintaan");
  return { ok: true, message: `${boleh.length} permintaan ${aksi === "BATAL" ? "dibatalkan" : "masuk daftar beli"}.` };
}

/** Barang yang sudah dibeli datang lagi → kembalikan ke antrian. */
export async function kembalikanPermintaan(id: string): Promise<Res> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.manageWms));
  const r = await prisma.permintaanBarang.updateMany({ where: { id, status: "BELI" }, data: { status: "DIMINTA" } });
  revalidatePath("/wms/permintaan");
  return { ok: !!r.count, message: r.count ? "Kembali ke antrian." : "Tidak bisa." };
}

"use server";

import { revalidatePath } from "next/cache";
import { requireHr } from "@/server/auth/rbac";
import { logActivity } from "@/server/activity-log";
import { webPelamar, STATUS_PELAMAR } from "@/server/rekrutmen";

type Hasil = { ok: boolean; message?: string };

export async function ubahPelamar(id: string, patch: { status?: string; catatan?: string | null; nilaiIsian?: Record<string, number> }): Promise<Hasil> {
  const ctx = await requireHr();
  if (patch.status && !(STATUS_PELAMAR as readonly string[]).includes(patch.status)) return { ok: false, message: "Status tidak valid." };
  try {
    await webPelamar({ body: { id, ...patch } });
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  await logActivity(ctx, { action: "UPDATE", entity: "Pelamar", entityId: id, after: patch as object }).catch(() => null);
  revalidatePath("/hr/rekrutmen");
  return { ok: true };
}

/** Hapus data pelamar + CV (permintaan pelamar / lewat 12 bulan). Tidak bisa dibatalkan. */
export async function hapusPelamar(id: string): Promise<Hasil> {
  const ctx = await requireHr();
  try {
    await webPelamar({ body: { id, hapus: true } });
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  await logActivity(ctx, { action: "DELETE", entity: "Pelamar", entityId: id }).catch(() => null);
  revalidatePath("/hr/rekrutmen");
  return { ok: true };
}

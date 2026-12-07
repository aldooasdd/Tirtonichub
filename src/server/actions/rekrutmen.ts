"use server";

import { revalidatePath } from "next/cache";
import { requireHr } from "@/server/auth/rbac";
import { logActivity } from "@/server/activity-log";
import { webPelamar, webLowongan, STATUS_PELAMAR, type Lowongan } from "@/server/rekrutmen";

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

/** Simpan lowongan /career (tanpa slug = baru). Halaman career website langsung diperbarui. */
export async function simpanLowongan(l: Partial<Lowongan>): Promise<Hasil & { slug?: string }> {
  const ctx = await requireHr();
  let slug: string;
  try {
    slug = (await webLowongan<{ slug: string }>({ body: l })).slug;
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  await logActivity(ctx, { action: l.slug ? "UPDATE" : "CREATE", entity: "Lowongan", entityId: slug, after: l as object }).catch(() => null);
  revalidatePath("/hr/rekrutmen/lowongan");
  return { ok: true, slug };
}

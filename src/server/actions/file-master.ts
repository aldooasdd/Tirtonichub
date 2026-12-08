"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireAuth } from "@/server/auth/rbac";
import { makeKey, putObject } from "@/server/storage";

type Res = { ok: boolean; message: string };

/** Upload foto ril (sudah dikompres di browser) ke 1 produk. Semua role boleh. */
export async function uploadFotoRil(fd: FormData): Promise<Res> {
  const { userId } = await requireAuth();
  const produkKey = String(fd.get("produkKey") ?? "").trim();
  const produkNama = String(fd.get("produkNama") ?? "").trim().slice(0, 255);
  const files = fd.getAll("foto").filter((f): f is File => f instanceof File && f.size > 0);
  if (!produkKey || !files.length) return { ok: false, message: "Pilih produk & foto." };
  for (const f of files) {
    if (!f.type.startsWith("image/")) return { ok: false, message: "File harus foto." };
    if (f.size > 8 * 1024 * 1024) return { ok: false, message: "Foto maksimal 8MB." };
  }
  for (const f of files) {
    const key = makeKey("foto-ril", "jpg");
    await putObject(key, Buffer.from(await f.arrayBuffer()), "image/jpeg");
    await prisma.fotoRil.create({ data: { produkKey, produkNama, key, createdById: userId } });
  }
  revalidatePath("/file-master");
  revalidatePath("/media/foto-afiliasi");
  return { ok: true, message: `${files.length} foto tersimpan.` };
}

/** Hapus foto ril. Semua role boleh (permintaan owner). ponytail: file di storage dibiarkan, bersihkan kalau ruang menipis. */
export async function hapusFotoRil(id: string): Promise<Res> {
  await requireAuth();
  await prisma.fotoRil.delete({ where: { id } }).catch(() => null);
  revalidatePath("/file-master");
  revalidatePath("/media/foto-afiliasi");
  return { ok: true, message: "Foto dihapus." };
}

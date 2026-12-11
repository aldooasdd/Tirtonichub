"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireMenu } from "@/server/auth/akses";
import { OWNER } from "@/lib/akses";
import { makeKey, putObject } from "@/server/storage";
import { buatPaket } from "@/server/status-wa";

type Res = { ok: boolean; message: string };
const PATH = "/channel/status-wa";
const isOwner = (roles: readonly string[]) => roles.some((r) => (OWNER as string[]).includes(r));

const isOs = (roles: readonly string[]) => roles.includes("ORDER_SPECIALIST") && !isOwner(roles);

/** Tandai paket hari ini sudah diposting di Status WA. OS hanya paketnya sendiri. */
export async function tandaiUpload(paketId: string): Promise<Res> {
  const ctx = await requireMenu("status-wa");
  const p = await prisma.statusPaket.findUnique({ where: { id: paketId }, select: { userId: true, postedAt: true } });
  if (!p) return { ok: false, message: "Paket tidak ditemukan." };
  if (isOs(ctx.allRoles) && ctx.userId !== p.userId) return { ok: false, message: "Bukan paketmu." };
  if (p.postedAt) return { ok: true, message: "Sudah ditandai." };
  await prisma.statusPaket.update({ where: { id: paketId }, data: { postedAt: new Date(), postedById: ctx.userId } });
  revalidatePath(PATH);
  return { ok: true, message: "Tercatat sudah upload." };
}

/** Susun ulang paket hari ini (yang belum diupload) untuk 1 OS. OS hanya paketnya sendiri. */
export async function susunUlang(userId: string): Promise<Res> {
  const ctx = await requireMenu("status-wa");
  if (isOs(ctx.allRoles) && ctx.userId !== userId) return { ok: false, message: "Bukan paketmu." };
  const n = await buatPaket(new Date(), { ulang: true, userId });
  revalidatePath(PATH);
  return n ? { ok: true, message: "Paket disusun ulang." } : { ok: false, message: "Paket sudah diupload, tidak disusun ulang." };
}

const JENIS = ["PROMO", "PAKET", "CUCI", "TESTIMONI", "TIPS"];
const angka = (v: FormDataEntryValue | null) => (String(v ?? "").replace(/\D/g, "") ? Number(String(v).replace(/\D/g, "")) : null);
const teks = (v: FormDataEntryValue | null, max = 500) => String(v ?? "").trim().slice(0, max) || null;
const tgl = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? new Date(`${v}T00:00:00Z`) : null);

/** Tambah bahan Status. Promo/paket/cuci gudang hanya Owner (dianggap sudah disetujui). */
export async function simpanMateri(fd: FormData): Promise<Res> {
  const ctx = await requireMenu("status-wa");
  const jenis = String(fd.get("jenis") ?? "");
  if (!JENIS.includes(jenis)) return { ok: false, message: "Jenis tidak dikenal." };
  if (["PROMO", "PAKET", "CUCI"].includes(jenis) && !isOwner(ctx.allRoles)) return { ok: false, message: "Promo, paket hemat & cuci gudang hanya Owner." };
  const judul = teks(fd.get("judul"), 200);
  if (!judul) return { ok: false, message: "Judul wajib diisi." };
  const f = fd.get("foto");
  let fotoKey: string | null = null;
  if (f instanceof File && f.size > 0) {
    if (!f.type.startsWith("image/")) return { ok: false, message: "File harus foto." };
    if (f.size > 8 * 1024 * 1024) return { ok: false, message: "Foto maksimal 8MB." };
    fotoKey = makeKey("status-wa", "jpg");
    await putObject(fotoKey, Buffer.from(await f.arrayBuffer()), f.type);
  }
  await prisma.statusMateri.create({
    data: {
      jenis, judul, isi: teks(fd.get("isi"), 1000), produkKey: teks(fd.get("produkKey"), 300),
      harga: angka(fd.get("harga")), hargaNormal: angka(fd.get("hargaNormal")),
      nama: teks(fd.get("nama"), 60), kota: teks(fd.get("kota"), 60), fotoKey,
      mulai: tgl(fd.get("mulai")), akhir: tgl(fd.get("akhir")), createdById: ctx.userId,
    },
  });
  revalidatePath(PATH);
  return { ok: true, message: "Bahan tersimpan. Masuk paket mulai penyusunan berikutnya." };
}

export async function nonaktifMateri(id: string): Promise<Res> {
  const ctx = await requireMenu("status-wa");
  const m = await prisma.statusMateri.findUnique({ where: { id }, select: { jenis: true } });
  if (!m) return { ok: false, message: "Bahan tidak ditemukan." };
  if (["PROMO", "PAKET", "CUCI"].includes(m.jenis) && !isOwner(ctx.allRoles)) return { ok: false, message: "Hanya Owner." };
  await prisma.statusMateri.update({ where: { id }, data: { aktif: false } });
  revalidatePath(PATH);
  return { ok: true, message: "Bahan dinonaktifkan." };
}

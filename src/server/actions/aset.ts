"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireAuth } from "@/server/auth/rbac";
import { ADMIN_ROLES } from "@/lib/roles";
import { dateKeyWIB } from "@/server/attendance/logic";
import { JENIS_ASET, STATUS_ASET, type ProfilMesin } from "@/lib/mesin-senar";
import { bacaFoto, cekKemarin, mesinCabang, profilDari } from "@/server/mesin-senar";

type R<T = object> = ({ ok: true } & T) | { ok: false; message: string };

async function adminSaja() {
  const ctx = await requireAuth();
  if (!ctx.allRoles.some((r) => ADMIN_ROLES.includes(r))) throw new Error("Hanya Admin & Bos.");
  return ctx;
}

export type AsetInput = {
  id?: string; kode: string; nama: string; jenis: string; merek?: string | null; model?: string | null; serial?: string | null;
  branchId?: string | null; status: string; tglBeli?: string | null; catatan?: string | null; profil?: ProfilMesin | null;
};

export async function simpanAset(a: AsetInput): Promise<R> {
  await adminSaja();
  const kode = a.kode.trim().toUpperCase(), nama = a.nama.trim();
  if (!kode || !nama) return { ok: false, message: "Kode & nama wajib." };
  if (!(a.jenis in JENIS_ASET) || !(a.status in STATUS_ASET)) return { ok: false, message: "Jenis/status tidak valid." };
  const profil = a.jenis === "MESIN_SENAR" && a.profil
    ? { digit: Math.min(10, Math.max(3, Math.round(a.profil.digit) || 8)), petunjuk: a.profil.petunjuk.trim().slice(0, 300) }
    : undefined;
  const data = {
    kode, nama, jenis: a.jenis, merek: a.merek?.trim() || null, model: a.model?.trim() || null, serial: a.serial?.trim() || null,
    status: a.status, tglBeli: a.tglBeli ? new Date(`${a.tglBeli}T00:00:00Z`) : null, catatan: a.catatan?.trim() || null,
    ...(profil ? { profil } : {}),
  };
  try {
    if (a.id) await prisma.aset.update({ where: { id: a.id }, data });
    else await prisma.aset.create({ data: { ...data, branchId: a.branchId || null } });
  } catch {
    return { ok: false, message: `Kode ${kode} sudah dipakai.` };
  }
  revalidatePath("/admin/aset");
  return { ok: true };
}

/** Pindah lokasi. Mesin senar: counter saat dicabut wajib (jadi counter akhir di cabang lama). */
export async function pindahAset(p: { asetId: string; keBranchId: string | null; counterCabut?: number | null; counterPasang?: number | null; catatan?: string }): Promise<R> {
  const ctx = await adminSaja();
  const a = await prisma.aset.findUnique({ where: { id: p.asetId } });
  if (!a) return { ok: false, message: "Aset tidak ditemukan." };
  if ((p.keBranchId || null) === a.branchId) return { ok: false, message: "Lokasi tujuan sama." };
  const mesin = a.jenis === "MESIN_SENAR";
  if (mesin && a.branchId && p.counterCabut == null) return { ok: false, message: "Isi counter mesin saat dicabut." };
  await prisma.$transaction([
    prisma.asetPindah.create({
      data: { asetId: a.id, dariBranchId: a.branchId, keBranchId: p.keBranchId || null, counterCabut: mesin ? p.counterCabut ?? null : null, counterPasang: mesin ? p.counterPasang ?? null : null, catatan: p.catatan?.trim() || null, olehId: ctx.userId },
    }),
    prisma.aset.update({ where: { id: a.id }, data: { branchId: p.keBranchId || null } }),
  ]);
  revalidatePath("/admin/aset");
  return { ok: true };
}

/** Kasir: foto counter 1 mesin → AI baca angka. Belum disimpan sampai dikonfirmasi. */
export async function bacaCounter(fd: FormData): Promise<R<{ key: string; nilaiAi: number | null }>> {
  const ctx = await requireAuth();
  const asetId = String(fd.get("asetId") ?? "");
  const file = fd.get("foto");
  if (!(file instanceof File) || !file.size) return { ok: false, message: "Ambil foto counter dulu." };
  if (file.size > 8_000_000) return { ok: false, message: "Foto terlalu besar (maks 8 MB)." };
  const a = await prisma.aset.findUnique({ where: { id: asetId } });
  if (!a || a.jenis !== "MESIN_SENAR" || (a.branchId !== ctx.branchId && !ctx.allRoles.some((r) => ADMIN_ROLES.includes(r)))) return { ok: false, message: "Mesin bukan di cabangmu." };
  return { ok: true, ...(await bacaFoto(Buffer.from(await file.arrayBuffer()), file.type || "image/jpeg", profilDari(a))) };
}

/** Simpan bacaan counter hari ini (dikonfirmasi staf). paksa = tetap simpan walau lebih kecil dari bacaan terakhir. */
export async function simpanCounter(p: { asetId: string; key: string; nilai: number; nilaiAi: number | null; paksa?: boolean }): Promise<R<{ peringatan?: string }>> {
  const ctx = await requireAuth();
  if (!ctx.branchId) return { ok: false, message: "Akun tak punya cabang." };
  if (!p.key.startsWith("counter-mesin")) return { ok: false, message: "Foto tidak valid." };
  const a = await prisma.aset.findUnique({ where: { id: p.asetId } });
  if (!a || a.jenis !== "MESIN_SENAR" || a.branchId !== ctx.branchId) return { ok: false, message: "Mesin bukan di cabangmu." };
  const { digit } = profilDari(a);
  if (!Number.isInteger(p.nilai) || p.nilai < 0 || p.nilai >= 10 ** digit) return { ok: false, message: `Counter harus angka 0–${10 ** digit - 1}.` };
  const tanggal = dateKeyWIB(new Date());
  const lalu = await prisma.counterMesin.findFirst({ where: { asetId: a.id, tanggal: { lt: tanggal } }, orderBy: { tanggal: "desc" } });
  // Lebih kecil dari kemarin & bukan dekat batas putaran → kemungkinan salah baca.
  if (!p.paksa && lalu && p.nilai < lalu.nilai && lalu.nilai < 10 ** digit * 0.9)
    return { ok: true, peringatan: `Counter ${p.nilai} lebih kecil dari bacaan terakhir (${lalu.nilai}). Periksa lagi angkanya.` };
  await prisma.counterMesin.upsert({
    where: { asetId_tanggal: { asetId: a.id, tanggal } },
    create: { asetId: a.id, branchId: ctx.branchId, tanggal, nilai: p.nilai, nilaiAi: p.nilaiAi, foto: p.key, olehId: ctx.userId },
    update: { nilai: p.nilai, nilaiAi: p.nilaiAi, foto: p.key, olehId: ctx.userId },
  });
  await cekKemarin(ctx.branchId, tanggal).catch((e) => console.error("[mesin-senar] cek", e));
  revalidatePath("/beranda");
  return { ok: true };
}

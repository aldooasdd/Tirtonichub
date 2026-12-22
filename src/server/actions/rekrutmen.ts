"use server";

import { revalidatePath } from "next/cache";
import { requireRecruitment } from "@/server/auth/rbac";
import { logActivity } from "@/server/activity-log";
import { prisma } from "@/server/db";
import { sendGowa, sendWa } from "@/server/wa";
import { gowaAkun } from "@/server/gowa-inbox";
import { analisisPelamar } from "@/server/rekrutmen-ai";
import { webPelamar, webLowongan, STATUS_PELAMAR, ALAMAT_CABANG, type Lowongan, type Pelamar } from "@/server/rekrutmen";

type Hasil = { ok: boolean; message?: string };

export async function ubahPelamar(id: string, patch: { status?: string; catatan?: string | null; nilaiIsian?: Record<string, number> }): Promise<Hasil> {
  const ctx = await requireRecruitment();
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
  const ctx = await requireRecruitment();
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
  const ctx = await requireRecruitment();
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

/** Jalankan ulang analisis AI (gagal otomatis / jawaban lama). */
export async function analisisUlang(id: string): Promise<Hasil> {
  await requireRecruitment();
  try {
    await analisisPelamar(id);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  revalidatePath(`/hr/rekrutmen/${id}`);
  revalidatePath("/hr/rekrutmen");
  return { ok: true };
}

const HARI = (tgl: string) => new Date(`${tgl}T00:00:00+07:00`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });

/** Kirim undangan interview ke WA pelamar dari nomor Tirtonichub (GOWA), status → Interview. */
export async function kirimInterview(id: string, j: { tanggal: string; jam: string; cabang: string; catatan?: string }): Promise<Hasil> {
  const ctx = await requireRecruitment();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(j.tanggal) || !/^\d{2}:\d{2}$/.test(j.jam)) return { ok: false, message: "Isi tanggal dan jam interview." };
  if (!ALAMAT_CABANG[j.cabang]) return { ok: false, message: "Pilih cabang." };
  let p: Pelamar;
  try {
    p = (await webPelamar<{ pelamar: Pelamar }>({ query: { id } })).pelamar;
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const catatan = (j.catatan ?? "").trim().slice(0, 500);
  const pesan = [
    `Halo ${p.nama}, terima kasih sudah melamar posisi ${p.judul ?? p.posisi} di Tirtonic Tennis Store.`,
    "",
    "Kami mengundang Anda untuk interview:",
    `Hari/tanggal: ${HARI(j.tanggal)}`,
    `Jam: ${j.jam.replace(":", ".")} WIB`,
    `Tempat: Tirtonic Tennis Store ${j.cabang}, ${ALAMAT_CABANG[j.cabang]}`,
    ...(catatan ? ["", catatan] : []),
    "",
    "Mohon balas pesan ini untuk konfirmasi kehadiran. Terima kasih.",
    "",
    "HR Tirtonic Tennis Store",
  ].join("\n");
  // Dari nomor Customer Care: akun GOWA berlabel "Customer Care" di GOWA_INBOX, cadangan n8n Customer Care (sendWa).
  const cs = gowaAkun().find((a) => /customer\s*care/i.test(a.label));
  const terkirim = (cs && (await sendGowa(p.telepon, pesan, { base: cs.base, auth: cs.auth }))) || (await sendWa(p.telepon, pesan));
  if (!terkirim) return { ok: false, message: "WA gagal terkirim. Cek koneksi WhatsApp Customer Care." };
  const u = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { fullName: true } });
  const interview = { tanggal: j.tanggal, jam: j.jam, cabang: j.cabang, catatan, dikirimAt: new Date().toISOString(), oleh: u?.fullName ?? "HR" };
  await webPelamar({ body: { id, status: "INTERVIEW", interview } }).catch(() => null);
  await logActivity(ctx, { action: "INTERVIEW", entity: "Pelamar", entityId: id, after: interview }).catch(() => null);
  revalidatePath(`/hr/rekrutmen/${id}`);
  revalidatePath("/hr/rekrutmen");
  return { ok: true };
}

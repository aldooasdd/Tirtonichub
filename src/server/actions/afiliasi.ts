"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { requireMenu } from "@/server/auth/akses";
import { rateLimit } from "@/server/rate-limit";
import { clientMeta } from "@/server/request-meta";
import { sendGowa } from "@/server/wa";
import { normPhone } from "@/lib/pos-rules";
import { hitungUntung } from "@/lib/afiliasi";
import { buatSesiAfiliator, hapusSesiAfiliator, katalogAfiliasi, requireAfiliator } from "@/server/afiliasi";

type Res = { ok: boolean; message: string; url?: string };
const PORTAL = () => (process.env.PORTAL_URL || "https://portal.tirtonichub.com").replace(/\/$/, "");

// ---------- Portal affiliator (publik) ----------

export async function daftarAfiliator(d: { nama: string; alamat: string; wa: string; bank: string; noRekening: string; password: string }): Promise<Res> {
  const { ip } = await clientMeta();
  if (!rateLimit(`afiliasi:daftar:${ip ?? "x"}`, 5, 600)) return { ok: false, message: "Terlalu banyak percobaan. Coba lagi nanti." };
  const nama = d.nama?.trim(), alamat = d.alamat?.trim(), bank = d.bank?.trim(), noRekening = d.noRekening?.replace(/[^\d]/g, "") ?? "";
  const wa = normPhone(d.wa ?? "");
  if (!nama || !alamat || !bank || !wa || noRekening.length < 5) return { ok: false, message: "Lengkapi nama, alamat, nomor WA, bank, dan nomor rekening." };
  if ((d.password ?? "").length < 8) return { ok: false, message: "Password minimal 8 karakter." };
  const ada = await prisma.afiliator.findUnique({ where: { waNumber: wa } });
  if (ada) return { ok: false, message: ada.status === "DITOLAK" ? "Nomor ini pernah ditolak. Hubungi Tirtonic." : "Nomor WA ini sudah terdaftar." };
  await prisma.afiliator.create({
    data: { nama: nama.slice(0, 120), alamat: alamat.slice(0, 500), waNumber: wa, bank: bank.slice(0, 60), noRekening: noRekening.slice(0, 30), passwordHash: hashPassword(d.password) },
  });
  const base = (process.env.APP_URL || "https://tirtonichub.com").replace(/\/$/, "");
  await kabariAdmin(`🤝 Pendaftar affiliator baru\n${nama} · ${wa}\n${bank} ${noRekening}\n${alamat}\nSetujui/tolak: ${base}/admin/afiliator`);
  return { ok: true, message: "Pendaftaran terkirim. Kamu akan dapat WA setelah disetujui." };
}

export async function masukAfiliator(wa: string, password: string): Promise<Res> {
  const { ip } = await clientMeta();
  const no = normPhone(wa ?? "");
  if (!rateLimit(`afiliasi:login:${ip ?? "x"}`, 10, 60) || (no && !rateLimit(`afiliasi:login:${no}`, 10, 300)))
    return { ok: false, message: "Terlalu banyak percobaan. Coba lagi nanti." };
  const a = no ? await prisma.afiliator.findUnique({ where: { waNumber: no } }) : null;
  if (!a || !verifyPassword(password ?? "", a.passwordHash)) return { ok: false, message: "Nomor WA atau password salah." };
  if (a.status === "PENDING") return { ok: false, message: "Pendaftaran masih menunggu persetujuan Tirtonic." };
  if (a.status !== "AKTIF") return { ok: false, message: "Akun tidak aktif. Hubungi Tirtonic." };
  await buatSesiAfiliator(a.id);
  redirect("/afiliasi/produk");
}

export async function keluarAfiliator() {
  await hapusSesiAfiliator();
  redirect("/afiliasi");
}

/** Affiliator buat pesanan → link tirtonic.com/o/{kode} (pelanggan isi alamat & transfer). Harga jual ≥ harga affiliator. */
export async function buatPesananAfiliasi(input: {
  nama: string; telepon: string; catatan: string;
  items: { productId: string; variantId: string | null; qty: number; hargaJual: number }[];
}): Promise<Res> {
  const a = await requireAfiliator();
  const telepon = normPhone(input.telepon ?? "") ?? "";
  if (!input.nama?.trim() || !telepon) return { ok: false, message: "Nama & nomor HP pelanggan wajib." };
  if (!input.items?.length) return { ok: false, message: "Pilih minimal 1 produk." };
  const kat = await katalogAfiliasi();
  const baris = [];
  for (const it of input.items) {
    const p = kat.find((k) => k.varian.some((v) => v.productId === it.productId && v.variantId === (it.variantId || null)));
    const v = p?.varian.find((x) => x.productId === it.productId && x.variantId === (it.variantId || null));
    if (!p || !v) return { ok: false, message: "Ada produk yang tidak lagi tersedia untuk affiliator." };
    baris.push({ ...it, qty: Math.floor(it.qty), hargaJual: Math.round(it.hargaJual), hargaAfiliator: v.hargaAfiliator, nama: p.nama, varian: v.label });
  }
  const h = hitungUntung(baris);
  if (!h.ok) return { ok: false, message: h.error };
  const { webBuatChat } = await import("@/server/marketplace/website");
  let r: Awaited<ReturnType<typeof webBuatChat>>;
  try {
    r = await webBuatChat({
      nama: input.nama.trim(), telepon, hubThread: `a:${a.id}`,
      catatan: [`Affiliator: ${a.nama} (${a.waNumber})`, input.catatan?.trim()].filter(Boolean).join("\n"),
      items: baris.map((b) => ({ productId: b.productId, variantId: b.variantId || null, qty: b.qty, harga: b.hargaJual })),
    });
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "tirtonic.com tidak menjawab." };
  }
  await prisma.afiliasiPesanan.create({
    data: {
      afiliatorId: a.id, kode: r.kode, invoice: r.invoice, nama: input.nama.trim(), telepon, subtotal: h.subtotal, untung: h.untung,
      items: baris.map(({ nama, varian, qty, hargaJual, hargaAfiliator }) => ({ nama, varian, qty, hargaJual, hargaAfiliator })),
    },
  });
  revalidatePath("/afiliasi/pesanan");
  return { ok: true, message: `Pesanan ${r.invoice} dibuat. Kirim link ini ke pelanggan (berlaku 24 jam).`, url: r.url };
}

// ---------- Admin (Owner: Channel → Afiliator) ----------

export async function putuskanAfiliator(id: string, setuju: boolean): Promise<Res> {
  const ctx = await requireMenu("afiliator");
  const a = await prisma.afiliator.findUnique({ where: { id } });
  if (!a) return { ok: false, message: "Pendaftar tidak ditemukan." };
  await prisma.afiliator.update({ where: { id }, data: { status: setuju ? "AKTIF" : "DITOLAK", disetujuiAt: new Date(), disetujuiOleh: ctx.userId } });
  if (!setuju) await prisma.afiliatorSesi.deleteMany({ where: { afiliatorId: id } });
  const pesan = setuju
    ? `Halo ${a.nama}, pendaftaran affiliator Tirtonic kamu sudah DISETUJUI 🎉\nMasuk di ${PORTAL()} pakai nomor WA ini & password yang kamu buat.`
    : `Halo ${a.nama}, mohon maaf pendaftaran affiliator Tirtonic kamu belum bisa kami setujui.`;
  const terkirim = await sendGowa(a.waNumber, pesan).catch(() => false);
  revalidatePath("/admin/afiliator");
  return { ok: true, message: `${a.nama} ${setuju ? "disetujui" : "ditolak"}.${terkirim ? " WA terkirim." : " WA gagal terkirim."}` };
}

/** Buka/tutup produk untuk affiliator dan/atau atur diskon khusus (%) — massal. */
export async function aturProdukAfiliasi(keys: string[], aksi: { buka: true; diskon?: number } | { buka: false }): Promise<Res> {
  await requireMenu("afiliator");
  const ks = [...new Set(keys.filter(Boolean))];
  if (!ks.length) return { ok: false, message: "Pilih produk dulu." };
  if (!aksi.buka) {
    await prisma.afiliasiProduk.deleteMany({ where: { produkKey: { in: ks } } });
  } else {
    const d = aksi.diskon;
    if (d !== undefined && !(Number.isInteger(d) && d >= 0 && d <= 90)) return { ok: false, message: "Diskon 0–90%." };
    await prisma.$transaction(ks.map((k) => prisma.afiliasiProduk.upsert({ where: { produkKey: k }, create: { produkKey: k, diskon: d ?? 0 }, update: d === undefined ? {} : { diskon: d } })));
  }
  revalidatePath("/admin/afiliator");
  return { ok: true, message: `${ks.length} produk ${aksi.buka ? (aksi.diskon !== undefined ? `dibuka, diskon ${aksi.diskon}%` : "dibuka") : "dihapus dari afiliasi"}.` };
}

/** Penerima notifikasi internal affiliator (bawaan Ridho; AFILIASI_NOTIF_EMAILS, pisah koma). */
async function kabariAdmin(pesan: string) {
  const emails = (process.env.AFILIASI_NOTIF_EMAILS || "ridho@tirtonichub.com").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  const us = await prisma.user.findMany({ where: { email: { in: emails }, isActive: true }, select: { waNumber: true } });
  for (const u of us) await sendGowa(u.waNumber, pesan).catch(() => false);
}

/** Affiliator tarik seluruh saldo (untung pesanan selesai yang belum dibayar & belum diajukan) → antre di Admin → Afiliator. */
export async function ajukanWithdraw(): Promise<Res> {
  const a = await requireAfiliator();
  if (await prisma.afiliasiWithdraw.findFirst({ where: { afiliatorId: a.id, status: "MENUNGGU" } }))
    return { ok: false, message: "Masih ada pengajuan withdraw yang menunggu transfer." };
  const rows = await prisma.afiliasiPesanan.findMany({ where: { afiliatorId: a.id, status: "DELIVERED", dibayarAt: null, withdrawId: null }, select: { id: true, untung: true } });
  const jumlah = rows.reduce((s, r) => s + r.untung, 0);
  if (jumlah <= 0) return { ok: false, message: "Saldo kosong." };
  const w = await prisma.$transaction(async (tx) => {
    const w = await tx.afiliasiWithdraw.create({ data: { afiliatorId: a.id, jumlah } });
    await tx.afiliasiPesanan.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { withdrawId: w.id } });
    return w;
  });
  const base = (process.env.APP_URL || "https://tirtonichub.com").replace(/\/$/, "");
  await kabariAdmin(`💸 Withdraw affiliator\n${a.nama} · ${a.waNumber}\nRp${jumlah.toLocaleString("id-ID")} → ${a.bank} ${a.noRekening}\nTransfer lalu klik "Sudah transfer": ${base}/admin/afiliator?tab=withdraw`);
  revalidatePath("/afiliasi/produk");
  return { ok: true, message: `Withdraw Rp${w.jumlah.toLocaleString("id-ID")} diajukan. Kamu dapat WA setelah ditransfer.` };
}

/** Owner: withdraw sudah ditransfer (WA ke affiliator) atau ditolak (saldo kembali). */
export async function putuskanWithdraw(id: string, transfer: boolean, catatan = ""): Promise<Res> {
  const ctx = await requireMenu("afiliator");
  const w = await prisma.afiliasiWithdraw.findUnique({ where: { id }, include: { afiliator: true } });
  if (!w || w.status !== "MENUNGGU") return { ok: false, message: "Pengajuan tidak ditemukan / sudah diproses." };
  const now = new Date();
  await prisma.$transaction([
    prisma.afiliasiWithdraw.update({ where: { id }, data: { status: transfer ? "DITRANSFER" : "DITOLAK", catatan: catatan.trim() || null, diputusAt: now, diputusOleh: ctx.userId } }),
    transfer
      ? prisma.afiliasiPesanan.updateMany({ where: { withdrawId: id }, data: { dibayarAt: now } })
      : prisma.afiliasiPesanan.updateMany({ where: { withdrawId: id }, data: { withdrawId: null } }),
  ]);
  const a = w.afiliator, rp = `Rp${w.jumlah.toLocaleString("id-ID")}`;
  const terkirim = await sendGowa(
    a.waNumber,
    transfer
      ? `Halo ${a.nama}, withdraw ${rp} sudah kami transfer ke ${a.bank} ${a.noRekening}. Terima kasih 🙏`
      : `Halo ${a.nama}, withdraw ${rp} belum bisa kami proses${catatan.trim() ? ` (${catatan.trim()})` : ""}. Saldo kembali ke akun kamu.`,
  ).catch(() => false);
  revalidatePath("/admin/afiliator");
  return { ok: true, message: `Withdraw ${a.nama} ${rp} ${transfer ? "ditandai sudah ditransfer" : "ditolak"}.${terkirim ? " WA terkirim." : " WA gagal terkirim."}` };
}

/** Affiliator ubah data sendiri (termasuk rekening & WA). Wajib password saat ini; ganti rekening/WA → WA pemberitahuan ke nomor lama. */
export async function ubahDataAfiliator(d: { nama: string; alamat: string; wa: string; bank: string; noRekening: string; passwordLama: string; passwordBaru: string }): Promise<Res> {
  const a = await requireAfiliator();
  if (!rateLimit(`afiliasi:ubah:${a.id}`, 10, 600)) return { ok: false, message: "Terlalu banyak percobaan. Coba lagi nanti." };
  if (!verifyPassword(d.passwordLama ?? "", a.passwordHash)) return { ok: false, message: "Password saat ini salah." };
  const nama = d.nama?.trim(), alamat = d.alamat?.trim(), bank = d.bank?.trim(), noRekening = d.noRekening?.replace(/[^\d]/g, "") ?? "";
  const wa = normPhone(d.wa ?? "");
  if (!nama || !alamat || !bank || !wa || noRekening.length < 5) return { ok: false, message: "Lengkapi nama, alamat, nomor WA, bank, dan nomor rekening." };
  if (d.passwordBaru && d.passwordBaru.length < 8) return { ok: false, message: "Password baru minimal 8 karakter." };
  if (wa !== a.waNumber && (await prisma.afiliator.findUnique({ where: { waNumber: wa } }))) return { ok: false, message: "Nomor WA itu sudah dipakai akun lain." };
  await prisma.afiliator.update({
    where: { id: a.id },
    data: {
      nama: nama.slice(0, 120), alamat: alamat.slice(0, 500), waNumber: wa, bank: bank.slice(0, 60), noRekening: noRekening.slice(0, 30),
      ...(d.passwordBaru ? { passwordHash: hashPassword(d.passwordBaru) } : {}),
    },
  });
  const berubah = [a.bank !== bank || a.noRekening !== noRekening ? `rekening → ${bank} ${noRekening}` : "", a.waNumber !== wa ? `nomor WA → ${wa}` : "", d.passwordBaru ? "password" : ""].filter(Boolean);
  if (berubah.length) await sendGowa(a.waNumber, `Data akun affiliator Tirtonic kamu diubah: ${berubah.join(", ")}. Kalau bukan kamu, segera hubungi Tirtonic.`).catch(() => false);
  revalidatePath("/afiliasi", "layout");
  return { ok: true, message: "Data tersimpan." };
}

"use server";

import { revalidatePath } from "next/cache";
import { requirePayroll } from "@/server/auth/rbac";
import { logActivity } from "@/server/activity-log";
import { prisma } from "@/server/db";
import { sendGowa } from "@/server/wa";
import { rekapDays } from "@/server/attendance/rekap";
import {
  ATURAN_AWAL, PTKP, type AturanCabang, hitungGaji, hitungThr, masaKerjaBulan, rentangPeriode,
  type Aturan, type Baris, type Hasil, type Input, type Profil, type Tunjangan,
} from "@/lib/payroll";

type Res = { ok: boolean; message?: string; id?: string };
const KUNCI = "payroll:aturan"; // disimpan di AkSetting (key-value)
const rp = (n: number) => "Rp" + n.toLocaleString("id-ID");
const tgl = (d: Date) => d.toLocaleDateString("id-ID", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const bulanNama = (b: string) => new Date(`${b}-01T00:00:00Z`).toLocaleDateString("id-ID", { timeZone: "UTC", month: "long", year: "numeric" });

// Bawaan dari brief Finance (18 Des 2026): Sleman = Jogja. Upah tetap = >1 th, kontrak = 3–12 bulan.
const CABANG_AWAL: [RegExp, AturanCabang][] = [
  [/semarang/i, { upahTetap: 3_701_709, upahKontrak: 2_730_000 }],
  [/solo|surakarta/i, { upahTetap: 2_570_000, upahKontrak: 1_950_000 }],
  [/jogja|yogya|sleman/i, { upahTetap: 2_624_387, upahKontrak: 2_002_000 }],
];

export async function aturanPayroll(): Promise<Aturan> {
  await requirePayroll();
  const [s, branches] = await Promise.all([prisma.akSetting.findUnique({ where: { key: KUNCI } }), prisma.branch.findMany({ select: { id: true, name: true } })]);
  const a: Aturan = { ...ATURAN_AWAL, ...(s ? (JSON.parse(s.value) as Partial<Aturan>) : {}) };
  const cabang = { ...a.cabang };
  for (const b of branches) {
    const awal = CABANG_AWAL.find(([re]) => re.test(b.name))?.[1];
    if (!cabang[b.id] && awal) cabang[b.id] = awal;
  }
  return { ...a, cabang };
}

export async function cabangPayroll() {
  await requirePayroll();
  return prisma.branch.findMany({ where: { NOT: { name: { contains: "office", mode: "insensitive" } } }, orderBy: { name: "asc" }, select: { id: true, name: true } });
}

export async function simpanAturan(a: Aturan): Promise<Res> {
  const ctx = await requirePayroll();
  const ok = a.mulaiTanggal >= 1 && a.mulaiTanggal <= 28 && a.hariKerja >= 1 && ["potong", "tanggung", "tidak"].includes(a.pph21);
  if (!ok) return { ok: false, message: "Aturan tidak valid (tanggal mulai 1–28, hari kerja ≥ 1)." };
  for (const c of Object.values(a.cabang ?? {})) if (![c.upahTetap, c.upahKontrak].every((n) => Number.isFinite(n) && n >= 0)) return { ok: false, message: "Aturan cabang tidak valid." };
  const value = JSON.stringify(a);
  await prisma.akSetting.upsert({ where: { key: KUNCI }, create: { key: KUNCI, value }, update: { value } });
  await logActivity(ctx, { action: "UPDATE", entity: "PayrollAturan", entityId: KUNCI, after: a }).catch(() => null);
  revalidatePath("/payroll");
  return { ok: true };
}

export type ProfilInput = Profil & { npwp: string; bank: string; noRek: string; atasNama: string };

export async function simpanProfil(userId: string, d: ProfilInput): Promise<Res> {
  const ctx = await requirePayroll();
  if (!(PTKP as readonly string[]).includes(d.ptkp)) return { ok: false, message: "Status PTKP tidak valid." };
  if (d.gajiPokok < 0) return { ok: false, message: "Gaji pokok tidak valid." };
  const tunjangan: Tunjangan[] = d.tunjangan.filter((t) => t.nama.trim() && t.nominal > 0).map((t) => ({ nama: t.nama.trim(), nominal: Math.round(t.nominal), ...(t.perHari ? { perHari: true } : {}) }));
  const data = {
    gajiPokok: Math.round(d.gajiPokok), tunjangan, ptkp: d.ptkp, bpjsKes: d.bpjsKes, bpjsTk: d.bpjsTk,
    npwp: d.npwp.trim() || null, bank: d.bank.trim() || null, noRek: d.noRek.replace(/\s/g, "") || null, atasNama: d.atasNama.trim() || null,
  };
  await prisma.gajiProfil.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  await logActivity(ctx, { action: "UPDATE", entity: "GajiProfil", entityId: userId }).catch(() => null);
  revalidatePath("/payroll");
  return { ok: true };
}

export async function tambahKasbon(userId: string, jumlah: number, cicilan: number, ket: string): Promise<Res> {
  const ctx = await requirePayroll();
  if (!(jumlah > 0) || !(cicilan > 0)) return { ok: false, message: "Isi jumlah & cicilan per periode." };
  const u = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { fullName: true } });
  const k = await prisma.kasbon.create({ data: { userId, jumlah: Math.round(jumlah), cicilan: Math.round(Math.min(cicilan, jumlah)), sisa: Math.round(jumlah), ket: ket.trim() || null, oleh: u?.fullName } });
  await logActivity(ctx, { action: "CREATE", entity: "Kasbon", entityId: k.id, after: { userId, jumlah, cicilan } }).catch(() => null);
  revalidatePath("/payroll");
  return { ok: true };
}

export async function hapusKasbon(id: string): Promise<Res> {
  const ctx = await requirePayroll();
  await prisma.kasbon.delete({ where: { id } });
  await logActivity(ctx, { action: "DELETE", entity: "Kasbon", entityId: id }).catch(() => null);
  revalidatePath("/payroll");
  return { ok: true };
}

/** Bulan kerja untuk THR. Staf Office: THR 1× upah walau belum 12 bulan (user 21 Des 2026); < 1 bulan tetap 0. */
const bulanThr = (u: { joinedAt: Date | null; branch: { name: string } | null }, sampai: Date) => {
  if (!u.joinedAt) return null;
  const b = masaKerjaBulan(u.joinedAt, sampai);
  return /office/i.test(u.branch?.name ?? "") && b >= 1 ? null : b;
};

const profilDari = (p: { gajiPokok: number; tunjangan: unknown; ptkp: string; bpjsKes: boolean; bpjsTk: boolean }): Profil => ({
  gajiPokok: p.gajiPokok, tunjangan: (p.tunjangan as Tunjangan[]) ?? [], ptkp: p.ptkp, bpjsKes: p.bpjsKes, bpjsTk: p.bpjsTk,
});

/** Hitung / hitung ulang semua slip periode DRAFT. Lembur & baris manual yang sudah diisi HR dipertahankan. */
async function hitungPeriode(periodeId: string) {
  const per = await prisma.gajiPeriode.findUniqueOrThrow({ where: { id: periodeId }, include: { slip: true } });
  const aturan = await aturanPayroll();
  const profil = await prisma.gajiProfil.findMany({ where: { gajiPokok: { gt: 0 }, user: { isActive: true } }, include: { user: { select: { joinedAt: true, branchId: true, branch: { select: { name: true } }, kasbon: { where: { sisa: { gt: 0 } }, orderBy: { tanggal: "asc" } } } } } });
  const lama = new Map(per.slip.map((s) => [s.userId, s.input as Input]));

  // Rekap absen periode (sampai hari ini kalau periode belum selesai).
  const absen = new Map<string, { hadir: number; alpa: number; izin: number; telatMenit: number; telatHarian: number[]; menitJadwal: number }>();
  const menit = (j: string) => { const [a, b] = j.split("–").map((x) => { const [h, m] = x.split(":").map(Number); return h * 60 + m; }); return Math.max(0, b - a); };
  if (per.jenis === "GAJI") {
    const hariIni = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }) + "T00:00:00Z");
    const dates: Date[] = [];
    for (let d = new Date(per.mulai); d <= per.sampai && d <= hariIni; d = new Date(d.getTime() + 86_400_000)) dates.push(d);
    for (const { rows } of await rekapDays(dates)) {
      for (const r of rows) {
        const a = absen.get(r.userId) ?? { hadir: 0, alpa: 0, izin: 0, telatMenit: 0, telatHarian: [], menitJadwal: 0 };
        if (r.lateMinutes > 0) a.telatHarian.push(r.lateMinutes);
        if (r.status === "ON_TIME" || r.status === "LATE") a.hadir++;
        if (r.status === "ABSENT") a.alpa++;
        if (r.status === "PERMIT" || r.kode === "IZIN") a.izin++;
        // Menit kerja terjadwal = jam shift roster (bukan jam absen); hari libur tidak dihitung.
        if (r.jadwal && r.status !== "HOLIDAY") a.menitJadwal += menit(r.jadwal);
        a.telatMenit += r.lateMinutes;
        absen.set(r.userId, a);
      }
    }
  }

  // Lembur yang di-ACC Kepala Cabang (Sales → Dashboard) → jam per hari; menggantikan isian manual HR.
  const lemburAcc = new Map<string, number[]>();
  if (per.jenis === "GAJI")
    for (const k of await prisma.klaim.findMany({ where: { jenis: "LEMBUR", status: "DISETUJUI", tanggal: { gte: per.mulai, lte: per.sampai } }, orderBy: { tanggal: "asc" } }))
      (lemburAcc.get(k.userId) ?? lemburAcc.set(k.userId, []).get(k.userId)!).push(k.jam ?? 0);

  for (const p of profil) {
    const prev = lama.get(p.userId);
    let input: Input;
    let rincian: Hasil;
    if (per.jenis === "THR") {
      input = { hadir: 0, alpa: 0, telatMenit: 0, lemburJam: 0, manual: prev?.manual ?? [], kasbon: [] };
      rincian = hitungThr(profilDari(p), aturan, bulanThr(p.user, per.sampai), input.manual);
    } else {
      const a = absen.get(p.userId) ?? { hadir: 0, alpa: 0, izin: 0, telatMenit: 0, telatHarian: [], menitJadwal: 0 };
      const kasbon = p.user.kasbon.map((k) => ({ id: k.id, nominal: Math.min(k.cicilan, k.sisa) }));
      const tetap = !p.user.joinedAt || masaKerjaBulan(p.user.joinedAt, per.sampai) >= 12;
      input = { ...a, lemburJam: prev?.lemburJam ?? 0, lemburHari: lemburAcc.get(p.userId) ?? prev?.lemburHari ?? [], kpiVideo: prev?.kpiVideo ?? [], cabangId: p.user.branchId, tetap, manual: prev?.manual ?? [], kasbon };
      rincian = hitungGaji(profilDari(p), aturan, input);
    }
    const data = { input, rincian, neto: rincian.neto };
    await prisma.gajiSlip.upsert({ where: { periodeId_userId: { periodeId, userId: p.userId } }, create: { periodeId, userId: p.userId, ...data }, update: data });
  }
  // Karyawan yang profilnya dihapus / nonaktif → slip draft dibuang.
  await prisma.gajiSlip.deleteMany({ where: { periodeId, userId: { notIn: profil.map((p) => p.userId) } } });
}

export async function buatPeriode(bulan: string, jenis: "GAJI" | "THR"): Promise<Res> {
  const ctx = await requirePayroll();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(bulan)) return { ok: false, message: "Pilih bulan." };
  if (await prisma.gajiPeriode.findUnique({ where: { bulan_jenis: { bulan, jenis } } })) return { ok: false, message: `${jenis === "THR" ? "THR" : "Gaji"} ${bulanNama(bulan)} sudah ada.` };
  const [mulai, sampai] = jenis === "THR" ? rentangPeriode(bulan, 1) : rentangPeriode(bulan, (await aturanPayroll()).mulaiTanggal);
  const per = await prisma.gajiPeriode.create({ data: { bulan, jenis, mulai, sampai } });
  await hitungPeriode(per.id);
  await logActivity(ctx, { action: "CREATE", entity: "GajiPeriode", entityId: per.id, after: { bulan, jenis } }).catch(() => null);
  revalidatePath("/payroll");
  return { ok: true, id: per.id };
}

export async function hitungUlang(periodeId: string): Promise<Res> {
  await requirePayroll();
  const per = await prisma.gajiPeriode.findUnique({ where: { id: periodeId } });
  if (per?.status !== "DRAFT") return { ok: false, message: "Hanya periode Draft yang bisa dihitung ulang." };
  await hitungPeriode(periodeId);
  revalidatePath(`/payroll/${periodeId}`);
  return { ok: true };
}

/** HR ubah lembur & baris manual (bonus +, potongan −) di satu slip Draft. */
export async function ubahSlip(slipId: string, d: { lemburJam: number; lemburHari?: number[]; kpiVideo?: number[]; manual: Baris[] }): Promise<Res> {
  const ctx = await requirePayroll();
  const s = await prisma.gajiSlip.findUnique({ where: { id: slipId }, include: { periode: true, user: { select: { joinedAt: true, branch: { select: { name: true } }, gajiProfil: true } } } });
  if (!s || s.periode.status !== "DRAFT") return { ok: false, message: "Slip tidak bisa diubah (periode sudah final)." };
  if (!s.user.gajiProfil) return { ok: false, message: "Profil gaji karyawan tidak ada." };
  const manual = d.manual.filter((m) => m.nama.trim() && m.nominal).map((m) => ({ nama: m.nama.trim(), nominal: Math.round(m.nominal) }));
  const lemburHari = (d.lemburHari ?? []).map((h) => Math.min(24, Math.max(0, Number(h) || 0))).filter((h) => h > 0);
  const kpiVideo = (d.kpiVideo ?? []).map((k) => Math.min(100, Math.max(0, Math.round(Number(k) || 0)))).filter((k) => k > 0);
  const input: Input = { ...(s.input as Input), kpiVideo, lemburJam: lemburHari.length ? lemburHari.reduce((x, h) => x + h, 0) : Math.max(0, d.lemburJam || 0), lemburHari, manual };
  const aturan = await aturanPayroll();
  const p = profilDari(s.user.gajiProfil);
  const rincian = s.periode.jenis === "THR" ? hitungThr(p, aturan, bulanThr(s.user, s.periode.sampai), manual) : hitungGaji(p, aturan, input);
  await prisma.gajiSlip.update({ where: { id: slipId }, data: { input, rincian, neto: rincian.neto } });
  await logActivity(ctx, { action: "UPDATE", entity: "GajiSlip", entityId: slipId, after: { lemburJam: input.lemburJam, lemburHari, manual } }).catch(() => null);
  revalidatePath(`/payroll/${s.periodeId}`);
  return { ok: true };
}

/** DRAFT → FINAL (cicilan kasbon dipotong dari sisa) → DIBAYAR. FINAL → DRAFT mengembalikan cicilan. */
export async function ubahStatusPeriode(periodeId: string, status: "DRAFT" | "FINAL" | "DIBAYAR", bayar?: { rekening: string; tanggal: string }): Promise<Res> {
  const ctx = await requirePayroll();
  const per = await prisma.gajiPeriode.findUnique({ where: { id: periodeId }, include: { slip: true } });
  if (!per) return { ok: false, message: "Periode tidak ada." };
  const boleh = { DRAFT: ["FINAL"], FINAL: ["DRAFT", "DIBAYAR"], DIBAYAR: [] as string[] }[per.status as "DRAFT" | "FINAL" | "DIBAYAR"] ?? [];
  if (!boleh.includes(status)) return { ok: false, message: "Perubahan status tidak diizinkan." };
  if (status === "DIBAYAR") {
    // Bayar gaji → jurnal: Beban gaji (D) / rekening bank yang dipilih (K) → saldo Kas & Bank berkurang.
    if (!bayar?.rekening || !/^\d{4}-\d{2}-\d{2}$/.test(bayar.tanggal ?? "")) return { ok: false, message: "Pilih rekening & tanggal bayar." };
    const { rekeningBayar, petaSemua, simpanJurnal } = await import("@/server/akuntansi");
    if (!(await rekeningBayar()).some((r) => r.kode === bayar.rekening)) return { ok: false, message: "Rekening tidak valid." };
    const beban = (await petaSemua()).get("beban:gaji") ?? (await prisma.akAkun.findFirst({ where: { aktif: true, tipe: { in: ["EXPS", "OEXP"] }, nama: { contains: "gaji", mode: "insensitive" } }, orderBy: { kode: "asc" }, select: { kode: true } }))?.kode;
    if (!beban) return { ok: false, message: "Akun beban gaji belum ada. Atur di Akuntansi → Jurnal Otomatis (beban:gaji)." };
    const total = per.slip.reduce((n, s) => n + s.neto, 0);
    // ponytail: dibukukan neto (yang ditransfer); potongan BPJS/PPh ke akun utang menyusul saat setoran dicatat Finance.
    try {
      await simpanJurnal({
        tanggal: new Date(`${bayar.tanggal}T12:00:00+07:00`),
        ket: `Bayar ${per.jenis === "THR" ? "THR" : "gaji"} ${bulanNama(per.bulan)} (${per.slip.length} karyawan)`,
        sumber: "GAJI", refId: periodeId, userId: ctx.userId,
        baris: [{ akun: beban, debit: total, kredit: 0 }, { akun: bayar.rekening, debit: 0, kredit: total }],
      });
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : "Gagal mencatat jurnal." };
    }
  }
  const arah = status === "FINAL" ? -1 : per.status === "FINAL" && status === "DRAFT" ? 1 : 0;
  await prisma.$transaction(async (tx) => {
    if (arah)
      for (const s of per.slip)
        for (const k of (s.input as Input).kasbon ?? []) await tx.kasbon.updateMany({ where: { id: k.id }, data: { sisa: { increment: arah * k.nominal } } });
    await tx.gajiPeriode.update({ where: { id: periodeId }, data: { status } });
  });
  await logActivity(ctx, { action: "UPDATE", entity: "GajiPeriode", entityId: periodeId, after: { status } }).catch(() => null);
  revalidatePath("/payroll");
  revalidatePath(`/payroll/${periodeId}`);
  return { ok: true };
}

export async function hapusPeriode(periodeId: string): Promise<Res> {
  const ctx = await requirePayroll();
  const per = await prisma.gajiPeriode.findUnique({ where: { id: periodeId } });
  if (per?.status !== "DRAFT") return { ok: false, message: "Hanya periode Draft yang bisa dihapus." };
  await prisma.gajiPeriode.delete({ where: { id: periodeId } });
  await logActivity(ctx, { action: "DELETE", entity: "GajiPeriode", entityId: periodeId }).catch(() => null);
  revalidatePath("/payroll");
  return { ok: true };
}

/** Kirim slip ke WA karyawan (WA Tirtonichub). slipId kosong = semua slip periode. Hanya periode FINAL/DIBAYAR. */
export async function kirimSlip(periodeId: string, slipId?: string): Promise<Res> {
  await requirePayroll();
  const per = await prisma.gajiPeriode.findUnique({ where: { id: periodeId } });
  if (!per || per.status === "DRAFT") return { ok: false, message: "Finalkan periode dulu sebelum kirim slip." };
  const slips = await prisma.gajiSlip.findMany({ where: { periodeId, ...(slipId ? { id: slipId } : {}) }, include: { user: { select: { fullName: true, waNumber: true } } } });
  let ok = 0;
  for (const s of slips) {
    const h = s.rincian as Hasil;
    const baris = (b: Baris[]) => b.map((x) => `• ${x.nama}: ${rp(x.nominal)}`);
    const pesan = [
      `*SLIP ${per.jenis === "THR" ? "THR" : "GAJI"} — ${bulanNama(per.bulan).toUpperCase()}*`,
      `Tirtonic Tennis Store`,
      "",
      `Nama: ${s.user.fullName}`,
      ...(per.jenis === "GAJI" ? [`Periode: ${tgl(per.mulai)} – ${tgl(per.sampai)}`, `Hadir ${(s.input as Input).hadir} hari`] : []),
      "",
      "*Pendapatan*",
      ...baris(h.pendapatan),
      `Total: ${rp(h.bruto)}`,
      ...(h.potongan.length ? ["", "*Potongan*", ...baris(h.potongan), `Total: ${rp(h.totalPotongan)}`] : []),
      "",
      `*Diterima: ${rp(h.neto)}*`,
      "",
      "Pertanyaan soal slip? Hubungi HR.",
    ].join("\n");
    if (await sendGowa(s.user.waNumber, pesan)) {
      ok++;
      await prisma.gajiSlip.update({ where: { id: s.id }, data: { kirimAt: new Date() } });
    }
  }
  revalidatePath(`/payroll/${periodeId}`);
  return ok === slips.length ? { ok: true, message: `${ok} slip terkirim.` } : { ok: false, message: `${ok}/${slips.length} slip terkirim. Cek koneksi WA Tirtonichub (GOWA).` };
}

/** Cari senar/barang di Hub (harga web dulu) → potongan salah stringing ½ harga. */
export async function cariBarang(q: string): Promise<{ nama: string; harga: number }[]> {
  await requirePayroll();
  if (q.trim().length < 2) return [];
  const rows = await prisma.marketplaceItem.findMany({
    where: { deletedAt: null, price: { gt: 0 }, name: { contains: q.trim(), mode: "insensitive" } },
    orderBy: [{ platform: "desc" }, { name: "asc" }], // WEBSITE > TOKOPEDIA > SHOPEE
    select: { name: true, price: true },
    take: 60,
  });
  const m = new Map<string, number>();
  for (const r of rows) if (!m.has(r.name)) m.set(r.name, r.price);
  return [...m].slice(0, 12).map(([nama, harga]) => ({ nama, harga }));
}

/** Target sales individu per bulan periode (AkSetting "target:YYYY-MM" = { userId: rupiah }). */
export async function simpanTarget(bulan: string, target: Record<string, number>): Promise<Res> {
  const ctx = await requirePayroll();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(bulan)) return { ok: false, message: "Pilih bulan." };
  const bersih = Object.fromEntries(Object.entries(target).filter(([, v]) => Number.isFinite(v) && v > 0).map(([k, v]) => [k, Math.round(v)]));
  const key = `target:${bulan}`, value = JSON.stringify(bersih);
  await prisma.akSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
  await logActivity(ctx, { action: "UPDATE", entity: "TargetSales", entityId: key }).catch(() => null);
  revalidatePath("/payroll/target");
  return { ok: true };
}

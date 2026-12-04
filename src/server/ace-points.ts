import { prisma } from "@/server/db";

// Ace Points pelanggan dari nota penjualan (SalesReport) yang SUDAH final (approvedAt != null).
// Dipakai /api/points (app toko) dan kasir /pos (tampil member). Lihat komentar di /api/points.

export const SINCE = new Date("2026-10-31T17:00:00.000Z"); // 2026-11-01 00:00 WIB
const ACE_VALUE = 1000; // 1 Ace = Rp1.000
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

// Tier berbasis belanja 12 bulan. rpPerAce = rupiah belanja untuk dapat 1 Ace.
// Urut dari syarat tertinggi ke terendah; tier pertama yang lolos dipakai.
const TIERS = [
  { name: "Prive", label: "Tirtonic Privé", qualify: 50_000_000, rpPerAce: 40_000 },
  { name: "Signature", label: "Tirtonic Signature", qualify: 15_000_000, rpPerAce: 65_000 },
  { name: "White", label: "Tirtonic White", qualify: 0, rpPerAce: 100_000 },
] as const;

const tierFor = (spend12mo: number) => TIERS.find((t) => spend12mo >= t.qualify) ?? TIERS[TIERS.length - 1];

// Tier berbasis flag keanggotaan (bukan belanja). Green = coach, Privé-flag = undangan.
const GREEN = { name: "Green", label: "Tirtonic Green (Coach)", rpPerAce: 50_000 } as const;
const PRIVE = TIERS[0]; // Tirtonic Privé

export const normPhone = (v: string | null): string | null => {
  const d = (v ?? "").replace(/\D/g, "");
  if (!d) return null;
  const n = d.startsWith("62") ? d : d.startsWith("0") ? "62" + d.slice(1) : d.startsWith("8") ? "62" + d : d;
  return n.length >= 9 && n.length <= 15 ? n : null;
};

// Nomor bisa tersimpan beda bentuk di SalesReport.phone (62.., 0.., 8..) — cocokkan semua varian.
const phoneVariants = (p: string): string[] => {
  const rest = p.startsWith("62") ? p.slice(2) : p;
  return Array.from(new Set([p, "0" + rest, rest, "+" + p]));
};

export const emptyPayload = () => {
  const cur = tierFor(0);
  const next = TIERS[TIERS.indexOf(cur) - 1] ?? null;
  return {
    phone: null,
    since: SINCE.toISOString(),
    tier: cur.name,
    tierLabel: cur.label,
    rpPerAce: cur.rpPerAce,
    balance: 0,
    points: 0, // kompat lama
    rp: 0,
    spend12mo: 0,
    total: 0,
    nextTier: next?.name ?? null,
    nextTierLabel: next?.label ?? null,
    spendToNext: next ? next.qualify : 0,
    pct: 0,
    count: 0,
  };
};

export async function acePoints(phone: string, opt: { coach?: boolean; prive?: boolean; raw?: boolean } = {}) {
  const coach = !!opt.coach;
  const prive = !!opt.prive;
  // Rate dari flag (rupiah-per-Ace lebih kecil = lebih bagus). Infinity = tak ada flag.
  const flagRate = prive ? PRIVE.rpPerAce : coach ? GREEN.rpPerAce : Infinity;

  // Nomor bisa tersimpan di field phone ATAU di field customer (kasir lama ketik
  // nomor di kolom nama). Cocokkan kedua field biar poin nota lama tetap kehitung.
  const pv = phoneVariants(phone);
  const rows = await prisma.salesReport.findMany({
    where: { OR: [{ phone: { in: pv } }, { customer: { in: pv } }], approvedAt: { not: null }, soldAt: { gte: SINCE } },
    select: { soldAt: true, grandTotal: true, notaNo: true }, // notaNo: tirtonic.com lewati order web yang sudah dicatat jadi nota
    orderBy: { soldAt: "asc" },
  });

  // Mode raw: kirim baris nota mentah. App toko menggabung dgn transaksi online
  // lalu hitung tier/poin gabungan sendiri (offline + online).
  if (opt.raw) return { phone, since: SINCE.toISOString(), rows };

  // Poin tiap nota pakai tier dari belanja 12 bulan berjalan SAMPAI nota itu (termasuk nota ybs).
  // Cocok dgn simulasi dokumen: Signature 20jt→307, Privé 60jt→1500.
  // ponytail: O(n²) atas nota 1 pelanggan (sedikit). Kalau 1 nomor pernah ribuan nota, ganti prefix-sum.
  let earned = 0;
  for (let i = 0; i < rows.length; i++) {
    const t = rows[i].soldAt.getTime();
    let window = 0;
    for (let j = 0; j <= i; j++) {
      if (rows[j].soldAt.getTime() > t - YEAR_MS) window += rows[j].grandTotal;
    }
    earned += Math.floor(rows[i].grandTotal / Math.min(tierFor(window).rpPerAce, flagRate));
  }

  // Tier sekarang + progres: belanja 12 bulan terakhir sampai hari ini.
  const cutoff = Date.now() - YEAR_MS;
  const spend12mo = rows.reduce((s, r) => (r.soldAt.getTime() > cutoff ? s + r.grandTotal : s), 0);
  const total = rows.reduce((s, r) => s + r.grandTotal, 0);
  // Tier tampil: tier belanja, tapi flag coach/prive bisa menaikkan (rate lebih bagus).
  let cur: { name: string; label: string; rpPerAce: number } = tierFor(spend12mo);
  let flagged = false;
  if (prive) { cur = PRIVE; flagged = true; }
  else if (coach && GREEN.rpPerAce < cur.rpPerAce) { cur = GREEN; flagged = true; }

  // Member flag = sudah "top" lewat keanggotaan → tak ada target belanja naik tier.
  const next = flagged ? null : (TIERS[TIERS.indexOf(cur as (typeof TIERS)[number]) - 1] ?? null);
  const spendToNext = next ? Math.max(0, next.qualify - spend12mo) : 0;
  const pct = next ? Math.round((spend12mo / next.qualify) * 100) : 100;

  return {
    phone,
    since: SINCE.toISOString(),
    tier: cur.name,
    tierLabel: cur.label,
    rpPerAce: cur.rpPerAce,
    balance: earned,
    points: earned, // kompat lama
    rp: earned * ACE_VALUE,
    spend12mo,
    total,
    nextTier: next?.name ?? null,
    nextTierLabel: next?.label ?? null,
    spendToNext,
    pct: Math.max(0, Math.min(100, pct)),
    count: rows.length,
  };
}

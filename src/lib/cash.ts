import { tglRekap, waktuRekap } from "@/server/penjualan-bersih";
import { prisma } from "@/server/db";
import { SETOR_AKUN } from "@/lib/rekening";
import { effectiveShiftCode } from "@/server/attendance/shift-schedule";

export type Buckets = { cash: number; mandiri: number; bca: number; bri: number };
export const zeroBuckets = (): Buckets => ({ cash: 0, mandiri: 0, bca: 0, bri: 0 });

export const BUCKET_LABEL: Record<keyof Buckets, string> = {
  cash: "Cash (laci)",
  mandiri: "EDC Mandiri",
  bca: "EDC BCA",
  bri: "EDC BRI",
};

/** Metode bayar POS → penempatan saldo kasir.
 *  Daftar POS: Tunai; CC/Debit/Debit Selain/QRIS + {BCA,BRI,Mandiri} → EDC bank itu.
 *  SHOPEE/TOKOPEDIA/WEBSITE = online (duit ke marketplace) dan Transfer (langsung ke rekening
 *  an Yupie Milenia, lihat lib/rekening) → null, tak masuk laci/EDC. */
export function bucketOf(method: string): keyof Buckets | null {
  const m = (method || "").toLowerCase();
  if (/shopee|tokopedia|website|tiktok|lazada|blibli|online|marketplace|transfer/.test(m)) return null;
  if (m.includes("mandiri")) return "mandiri";
  if (m.includes("bca")) return "bca";
  if (m.includes("bri")) return "bri";
  return /tunai|cash/.test(m) ? "cash" : null; // hanya tunai masuk laci; QRIS Midtrans (cair ke bank) & metode lain tidak
}

type Pay = { method?: string; amount?: number };

/** Pembayaran satu nota → uang masuk per laci/EDC. Total bayar > grandTotal = ada kembalian:
 *  kelebihan dipotong dari cash (kembalian keluar dari laci). */
export function notaBuckets(pays: Pay[], grandTotal: number): Buckets {
  const b = zeroBuckets();
  let paid = 0;
  for (const p of pays) {
    const amt = Math.max(0, Math.round(p.amount ?? 0));
    paid += amt;
    const bk = bucketOf(p.method ?? "");
    if (bk) b[bk] += amt;
  }
  if (grandTotal > 0 && paid > grandTotal) b.cash = Math.max(0, b.cash - (paid - grandTotal));
  return b;
}

export type KasirShift = "PAGI" | "SIANG";
export const SHIFT_LABEL: Record<KasirShift, string> = { PAGI: "Pagi", SIANG: "Siang" };

/** Kode jadwal → shift kasir. P/PA/LONG = Pagi, S/SA = Siang, lainnya (OH/O/WFH/…) tak buka kasir. */
export function kasirShift(code: string): KasirShift | null {
  if (code === "P" || code === "PA" || code === "LONG") return "PAGI";
  if (code === "S" || code === "SA") return "SIANG";
  return null;
}

/** Rentang UTC untuk 1 hari WIB (dateKey = UTC midnight tanggal WIB). */
function dayRange(dateKey: Date) {
  const start = new Date(dateKey.getTime() - 7 * 3600_000); // WIB 00:00
  return { start, end: new Date(start.getTime() + 86_400_000) };
}

export type CashReport = {
  masuk: Buckets; // penjualan offline per metode (hari itu, cabang itu)
  cashout: number; // total pembelian → keluar dari cash
  setor: number; // setor tunai Kepala Cabang ke bank → keluar dari cash
  expected: Buckets; // saldo seharusnya = saldo awal + masuk − keluar
};

export type BranchCashBoardData = {
  branch: { id: string; name: string };
  opened: boolean;
  open: Buckets;
  report: CashReport;
  close: Buckets | null;
};

/** Muat saldo kasir semua cabang (Office disembunyikan) untuk dateKey. Dipakai dashboard Finance. */
export async function loadBranchCashBoards(dateKey: Date): Promise<BranchCashBoardData[]> {
  const [branches, sessions] = await Promise.all([
    prisma.branch.findMany({
      where: { NOT: { name: { contains: "office", mode: "insensitive" } } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.cashSession.findMany({ where: { date: dateKey }, orderBy: { openedAt: "asc" } }),
  ]);
  // Bisa 2 sesi/cabang (Pagi+Siang, laci sama). Saldo awal = buka paling pagi; akhir = tutup sesi terakhir.
  const byBranch = new Map<string, typeof sessions>();
  for (const s of sessions) (byBranch.get(s.branchId) ?? byBranch.set(s.branchId, []).get(s.branchId)!).push(s);
  return Promise.all(
    branches.map(async (branch) => {
      const list = byBranch.get(branch.id) ?? [];
      const first = list[0] ?? null; // paling pagi
      const last = list[list.length - 1] ?? null; // shift terakhir
      const open: Buckets = first
        ? { cash: first.openCash, mandiri: first.openMandiri, bca: first.openBca, bri: first.openBri }
        : zeroBuckets();
      const report = await computeBranchCash(branch.id, dateKey, open);
      const close =
        last?.closedAt != null
          ? { cash: last.closeCash ?? 0, mandiri: last.closeMandiri ?? 0, bca: last.closeBca ?? 0, bri: last.closeBri ?? 0 }
          : null;
      return { branch, opened: list.length > 0, open, report, close };
    }),
  );
}

export type CashMovement = {
  id: string;
  at: Date;
  branch: string;
  kind: "in" | "out"; // penjualan masuk / pembelian keluar
  bucket: keyof Buckets;
  amount: number; // selalu positif; tanda dari kind
  note: string;
};

/** Riwayat uang masuk (penjualan) & keluar (pembelian), semua cabang, terbaru dulu.
 *  days = jumlah hari ke belakang (termasuk dateKey) biar bisa filter hari sebelumnya di UI. */
export async function loadCashMovements(dateKey: Date, take = 400, days = 30): Promise<CashMovement[]> {
  const end = dayRange(dateKey).end;
  const start = new Date(dayRange(dateKey).start.getTime() - (days - 1) * 86_400_000);
  const [sales, cashouts, setors] = await Promise.all([
    prisma.salesReport.findMany({
      where: { channel: "offline", branchId: { not: null }, soldAt: { gte: start, lt: end } },
      select: { id: true, soldAt: true, branchName: true, payments: true, grandTotal: true, notaNo: true },
    }),
    prisma.cashout.findMany({
      where: { branchId: { not: null }, source: "KASIR", createdAt: { gte: start, lt: end } }, // dari bank: bukan uang kasir
      select: { id: true, createdAt: true, branchName: true, amount: true, description: true },
    }),
    prisma.cashDeposit.findMany({
      where: { depositedAt: { gte: start, lt: end } },
      select: { id: true, depositedAt: true, branchName: true, amount: true },
    }),
  ]);

  const out: CashMovement[] = [];
  for (const s of sales) {
    const b = notaBuckets((Array.isArray(s.payments) ? s.payments : []) as Pay[], s.grandTotal);
    for (const bk of Object.keys(b) as (keyof Buckets)[]) {
      if (b[bk] <= 0) continue; // online/transfer tak masuk kasir
      out.push({ id: `${s.id}-${bk}`, at: s.soldAt, branch: s.branchName ?? "-", kind: "in", bucket: bk, amount: b[bk], note: s.notaNo ? `Nota ${s.notaNo}` : "Penjualan" });
    }
  }
  for (const c of cashouts)
    out.push({ id: c.id, at: c.createdAt, branch: c.branchName ?? "-", kind: "out", bucket: "cash", amount: c.amount, note: c.description || "Pembelian" });

  for (const d of setors)
    out.push({ id: d.id, at: d.depositedAt, branch: d.branchName, kind: "out", bucket: "cash", amount: d.amount, note: `Setor tunai → ${SETOR_AKUN}` });

  return out.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, take);
}

export type CashSessionRow = {
  id: string;
  branchId: string;
  branch: string;
  date: Date;
  openAt: Date;
  openBy: string;
  open: Buckets;
  closeAt: Date | null;
  closeBy: string | null;
  close: Buckets | null;
};

/** Riwayat buka/tutup kasir semua cabang (terbaru dulu). Dashboard kelompokkan per cabang. */
export async function loadCashSessions(take = 120): Promise<CashSessionRow[]> {
  const sessions = await prisma.cashSession.findMany({
    orderBy: { openedAt: "desc" },
    take,
    include: { branch: { select: { name: true } } },
  });
  const ids = [...new Set(sessions.flatMap((s) => [s.openedById, s.closedById]).filter(Boolean) as string[])];
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } }) : [];
  const name = new Map(users.map((u) => [u.id, u.fullName]));
  return sessions.map((s) => ({
    id: s.id,
    branchId: s.branchId,
    branch: s.branch.name,
    date: s.date,
    openAt: s.openedAt,
    openBy: name.get(s.openedById) ?? "-",
    open: { cash: s.openCash, mandiri: s.openMandiri, bca: s.openBca, bri: s.openBri },
    closeAt: s.closedAt,
    closeBy: s.closedById ? name.get(s.closedById) ?? "-" : null,
    close: s.closedAt != null ? { cash: s.closeCash ?? 0, mandiri: s.closeMandiri ?? 0, bca: s.closeBca ?? 0, bri: s.closeBri ?? 0 } : null,
  }));
}

const MONTH_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export type SalesTrend = { labels: string[]; series: { id: string; name: string; points: number[] }[] };
export type SalesTrends = { harian: SalesTrend; bulanan: SalesTrend; tahunan: SalesTrend };

type BranchLite = { id: string; name: string };
type SaleLite = { branchId: string | null; wib: Date; grandTotal: number };

/** Bikin 1 trend: bucket penjualan per kunci waktu. keyOf(wib) harus cocok salah satu key. */
function trendFrom(branches: BranchLite[], sales: SaleLite[], keys: { k: string; label: string }[], keyOf: (wib: Date) => string): SalesTrend {
  const idx = new Map(keys.map((kk, i) => [kk.k, i]));
  const byBranch = new Map(branches.map((b) => [b.id, new Array(keys.length).fill(0) as number[]]));
  for (const s of sales) {
    const arr = s.branchId ? byBranch.get(s.branchId) : null;
    if (!arr) continue; // cabang Office / terhapus
    const i = idx.get(keyOf(s.wib));
    if (i != null) arr[i] += s.grandTotal;
  }
  return { labels: keys.map((k) => k.label), series: branches.map((b) => ({ id: b.id, name: b.name, points: byBranch.get(b.id)! })) };
}

/** Trend penjualan per cabang: harian (30 hr), bulanan (6 bln), tahunan (5 th). WIB. 1 query. */
export async function loadBranchSalesTrends(now = new Date()): Promise<SalesTrends> {
  const wib = new Date(now.getTime() + 7 * 3600_000);
  const y0 = wib.getUTCFullYear(), m0 = wib.getUTCMonth(), d0 = wib.getUTCDate();

  const dayKeys: { k: string; label: string }[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.UTC(y0, m0, d0 - i));
    dayKeys.push({ k: `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`, label: `${d.getUTCDate()}/${d.getUTCMonth() + 1}` });
  }
  const monKeys: { k: string; label: string }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(y0, m0 - i, 1));
    monKeys.push({ k: `${d.getUTCFullYear()}-${d.getUTCMonth()}`, label: MONTH_ID[d.getUTCMonth()] });
  }
  const yrKeys: { k: string; label: string }[] = [];
  for (let i = 4; i >= 0; i--) yrKeys.push({ k: String(y0 - i), label: String(y0 - i) });

  const from = new Date(Date.UTC(y0 - 5, 0, 1) - 7 * 3600_000); // 5 th lalu (WIB), paling lebar
  const [branchRows, rows, mpRows] = await Promise.all([
    prisma.branch.findMany({
      where: { NOT: { name: { contains: "office", mode: "insensitive" } } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    // Offline per cabang. Online input Admin tak dihitung — online pakai order API per marketplace.
    prisma.salesReport.findMany({
      where: { soldAt: { gte: from }, channel: "offline" },
      select: { branchId: true, soldAt: true, grandTotal: true },
    }),
    // Order API Shopee/Tokopedia/tirtonic.com. Batal & belum bayar tak dihitung.
    prisma.marketplaceOrder.findMany({
      where: { ...waktuRekap(from), shopId: { not: "demo" }, NOT: [{ status: { contains: "CANCEL" } }, { status: "UNPAID" }] },
      select: { platform: true, orderedAt: true, notaAt: true, total: true },
    }),
  ]);
  // Online tak punya cabang → bucket per marketplace biar ikut Total Penjualan Semua Cabang.
  const online = [
    { id: "SHOPEE", name: "Shopee" },
    { id: "TOKOPEDIA", name: "Tokopedia" },
    { id: "WEBSITE", name: "Website" },
    { id: "BLIBLI", name: "Blibli" },
  ];
  const branches = [...branchRows, ...online];
  const wibOf = (d: Date) => new Date(d.getTime() + 7 * 3600_000);
  const sales: SaleLite[] = [
    ...rows.map((s) => ({ branchId: s.branchId, wib: wibOf(s.soldAt), grandTotal: s.grandTotal })),
    ...mpRows.map((o) => ({ branchId: o.platform, wib: wibOf(tglRekap(o)), grandTotal: o.total })),
  ];

  return {
    harian: trendFrom(branches, sales, dayKeys, (w) => `${w.getUTCFullYear()}-${w.getUTCMonth()}-${w.getUTCDate()}`),
    bulanan: trendFrom(branches, sales, monKeys, (w) => `${w.getUTCFullYear()}-${w.getUTCMonth()}`),
    tahunan: trendFrom(branches, sales, yrKeys, (w) => String(w.getUTCFullYear())),
  };
}

/** Hitung saldo seharusnya dari penjualan offline + pembelian hari itu di cabang. */
export async function computeBranchCash(branchId: string, dateKey: Date, open: Buckets): Promise<CashReport> {
  const { start, end } = dayRange(dateKey);
  const [sales, cashoutAgg, setorAgg] = await Promise.all([
    prisma.salesReport.findMany({
      where: { channel: "offline", branchId, soldAt: { gte: start, lt: end } },
      select: { payments: true, grandTotal: true },
    }),
    prisma.cashout.aggregate({ where: { branchId, source: "KASIR", createdAt: { gte: start, lt: end } }, _sum: { amount: true } }),
    prisma.cashDeposit.aggregate({ where: { branchId, depositedAt: { gte: start, lt: end } }, _sum: { amount: true } }),
  ]);

  const masuk = zeroBuckets();
  for (const s of sales) {
    const b = notaBuckets((Array.isArray(s.payments) ? s.payments : []) as Pay[], s.grandTotal);
    for (const bk of Object.keys(b) as (keyof Buckets)[]) masuk[bk] += b[bk]; // online/transfer tak masuk
  }
  const cashout = cashoutAgg._sum.amount ?? 0;
  const setor = setorAgg._sum.amount ?? 0;
  const expected: Buckets = {
    cash: open.cash + masuk.cash - cashout - setor,
    mandiri: open.mandiri + masuk.mandiri,
    bca: open.bca + masuk.bca,
    bri: open.bri + masuk.bri,
  };
  return { masuk, cashout, setor, expected };
}

/** Wakil shift terakhir (Siang) wajib tutup saldo kasir sebelum absen pulang: shift Siang hari itu & kasir cabang masih terbuka.
 *  Satu sumber untuk penjaga absen pulang DAN tampilnya form tutup kasir (beranda & /absen), apa pun role aktifnya. */
export async function mustCloseCash(user: { id: string; fullName: string; branchId: string | null }, dateKey: Date): Promise<boolean> {
  if (!user.branchId) return false;
  if (kasirShift(await effectiveShiftCode(user, dateKey)) !== "SIANG") return false;
  return !!(await prisma.cashSession.findFirst({ where: { branchId: user.branchId, date: dateKey, closedAt: null }, select: { id: true } }));
}

/** Uang masuk Midtrans 1 hari (dari–sampai): QRIS kasir per cabang + pesanan tirtonic.com (bukan transfer chat). Cair ke rekening H+1. */
export async function loadMidtrans(dari: Date, sampai: Date): Promise<{ id: string; name: string; v: number }[]> {
  const [nota, web] = await Promise.all([
    prisma.salesReport.findMany({ where: { channel: "offline", soldAt: { gte: dari, lt: sampai } }, select: { branchId: true, branchName: true, payments: true } }),
    prisma.marketplaceOrder.findMany({
      where: { platform: "WEBSITE", shopId: { not: "demo" }, ...waktuRekap(dari, sampai), NOT: [{ status: { contains: "CANCEL" } }, { status: "UNPAID" }, { payment: { startsWith: "Chat" } }] },
      select: { total: true },
    }),
  ]);
  const per = new Map<string, { id: string; name: string; v: number }>();
  for (const s of nota)
    for (const p of (Array.isArray(s.payments) ? s.payments : []) as Pay[])
      if (/^qris$|midtrans/i.test((p.method ?? "").trim())) {
        const k = s.branchId ?? s.branchName ?? "-";
        const r = per.get(k) ?? per.set(k, { id: k, name: s.branchName ?? "-", v: 0 }).get(k)!;
        r.v += Math.max(0, Math.round(p.amount ?? 0));
      }
  const w = web.reduce((n, o) => n + o.total, 0);
  return [...per.values(), ...(w ? [{ id: "web", name: "tirtonic.com", v: w }] : [])];
}

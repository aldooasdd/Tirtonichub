// Daily Sales (kotor) & Monthly Sales (bersih): satu daftar transaksi, tiap baris kotor → potongan → bersih.
// Sumber: nota toko (SalesReport offline yang disetujui) + pesanan Shopee/Tokopedia/tirtonic.com (Blibli menyusul).
// Potongan = biaya (keputusan 18 Des 2026). Bulan ikut tanggal transaksi; yang belum cair = estimasi.
import { prisma } from "@/server/db";
import { CETAK } from "@/server/marketplace/nota-otomatis";
import { getSetting } from "@/server/akuntansi";
import { MDR_BAWAAN, METODE_MDR } from "@/lib/rekening";

export type Status = "Cair" | "Estimasi" | "Belum cair";
export type Trx = {
  tgl: Date;
  ref: string; // no nota / order SN
  channel: string; // "Toko Jogja", "Shopee", ...
  metode: string;
  kotor: number;
  potongan: { jenis: string; amount: number }[];
  bersih: number;
  status: Status;
};

const WIB = 7 * 3600_000;
/** Awal hari/bulan WIB → Date UTC. */
export const awalWib = (y: number, m: number, d = 1) => new Date(Date.UTC(y, m, d) - WIB);
const MP: Record<string, string> = { SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia", WEBSITE: "tirtonic.com" };

/** Metode nota (termasuk nama lama dari nota OCR: "QRIS BCA", "CC BCA", "Debit Selain BCA") → kunci MDR ("QRIS", "Kredit BCA", "Debit BCA"). */
export function kunciMdr(method: string): string | null {
  const m = method.trim();
  if (/^qris/i.test(m)) return "QRIS";
  const bank = /mandiri/i.test(m) ? "Mandiri" : /bri\b/i.test(m) ? "BRI" : /bca/i.test(m) ? "BCA" : null;
  if (/^(cc|kredit|kartu kredit)\b/i.test(m)) return `Kredit ${bank ?? "BCA"}`;
  if (/^debit\b/i.test(m)) return `Debit ${bank ?? "BCA"}`;
  return null;
}

/** MDR web (Midtrans) per metode bayar; ponytail: tarif publik Midtrans, kira-kira — ganti kalau Finance punya tarif kontrak. */
export function mdrWeb(payment: string | null, total: number): number {
  const p = (payment ?? "").toLowerCase();
  if (!p || p.startsWith("chat")) return 0; // pesanan chat: transfer langsung ke rekening, bukan Midtrans
  // Tarif Midtrans (midtrans.com/id/biaya, Des 2026). QRIS, GoPay & ShopeePay sudah termasuk PPN; lainnya + PPN 11%.
  if (p.includes("qris")) return total * 0.007;
  if (p.includes("gopay") || p.includes("shopeepay")) return total * 0.02;
  const ppn = (f: number) => f * 1.11; // ponytail: PPN 12% × DPP 11/12; ubah di sini kalau aturan PPN berubah
  if (p.includes("dana") || p.includes("ovo")) return ppn(total * 0.015);
  if (p.includes("akulaku")) return ppn(total * 0.017);
  if (p.includes("kredivo")) return ppn(total * 0.02);
  if (p.includes("credit") || p.includes("kartu") || p.includes("card")) return ppn(total * 0.029 + 2000);
  if (p.includes("indomaret") || p.includes("alfamart") || p.includes("cstore")) return ppn(5000);
  return ppn(4000); // VA / transfer bank / echannel (Mandiri)
}

/** Pesanan online masuk rekap saat nota dicetak di POS (notaAt); pesanan sebelum CETAK tetap per tanggal pesan. */
export const waktuRekap = (dari: Date, sampai?: Date) => ({
  OR: [
    { orderedAt: { gte: dari, lt: sampai && sampai < CETAK ? sampai : CETAK } },
    { orderedAt: { gte: CETAK }, notaAt: { gte: dari, ...(sampai ? { lt: sampai } : {}) } },
  ],
});
export const tglRekap = (o: { orderedAt: Date; notaAt: Date | null }) => (o.orderedAt < CETAK ? o.orderedAt : (o.notaAt ?? o.orderedAt));
export async function transaksi(dari: Date, sampai: Date): Promise<Trx[]> {
  const mdr: Record<string, number> = {};
  for (const m of METODE_MDR) mdr[m] = (Number((await getSetting(`mdr:${m}`)) ?? String(MDR_BAWAAN[m] ?? 0)) || 0) / 100;

  const [nota, orders, rasio] = await Promise.all([
    prisma.salesReport.findMany({
      where: { channel: "offline", approvedAt: { not: null }, soldAt: { gte: dari, lt: sampai } },
      select: { notaNo: true, id: true, soldAt: true, branchName: true, grandTotal: true, payments: true },
      orderBy: { soldAt: "asc" },
    }),
    prisma.marketplaceOrder.findMany({
      where: { platform: { in: Object.keys(MP) }, shopId: { not: "demo" }, ...waktuRekap(dari, sampai), NOT: [{ status: { contains: "CANCEL" } }, { status: "UNPAID" }] },
      select: { platform: true, orderSn: true, orderedAt: true, notaAt: true, total: true, netAmount: true, payment: true },
      
    }),
    rasioPotongan(),
  ]);

  const out: Trx[] = [];
  for (const r of nota) {
    const semuaBayar = (r.payments as { method?: string; amount?: number }[] | null) ?? [];
    // Bayar "WEBSITE" = pesanan tirtonic.com yang diambil di toko → sudah dihitung di channel tirtonic.com.
    const web = semuaBayar.filter((p) => /^website$/i.test(p.method ?? "")).reduce((n, p) => n + (Number(p.amount) || 0), 0);
    const pays = semuaBayar.filter((p) => !/^website$/i.test(p.method ?? ""));
    const kotor = r.grandTotal - web;
    if (kotor <= 0) continue;
    const potongan = pays.flatMap((p) => {
      const k = kunciMdr(p.method ?? "");
      const amount = k && mdr[k] ? Math.round((Number(p.amount) || 0) * mdr[k]) : 0;
      return amount ? [{ jenis: k === "QRIS" ? `MDR ${p.method}` : `MDR EDC ${p.method}`, amount }] : [];
    });
    const pot = potongan.reduce((n, p) => n + p.amount, 0);
    out.push({
      tgl: r.soldAt,
      ref: r.notaNo || r.id.slice(-8),
      channel: `Toko ${(r.branchName ?? "-").replace(/^Tirtonic\s+(Cabang\s+)?/i, "")}`,
      metode: pays.map((p) => p.method).filter(Boolean).join(" + ") || "-",
      kotor,
      potongan,
      bersih: kotor - pot,
      // ponytail: EDC/QRIS tetap estimasi sampai pencocokan mutasi rekening dibuat.
      status: pot ? "Estimasi" : "Cair",
    });
  }
  for (const o of orders) {
    const ch = MP[o.platform];
    let potongan: Trx["potongan"];
    let status: Status;
    if (o.platform === "WEBSITE") {
      potongan = [{ jenis: "Biaya Midtrans", amount: Math.round(mdrWeb(o.payment, o.total)) }];
      // Tarif pasti (kontrak Midtrans); dianggap cair 2 hari setelah bayar (settlement Midtrans belum ditarik).
      status = Date.now() - o.orderedAt.getTime() > 2 * 86_400_000 ? "Cair" : "Belum cair";
    } else if (o.netAmount != null) {
      potongan = [{ jenis: `Biaya ${ch}`, amount: o.total - o.netAmount }];
      status = "Cair";
    } else {
      potongan = [{ jenis: `Biaya ${ch} (estimasi)`, amount: Math.round(o.total * (rasio[o.platform] ?? 0)) }];
      status = rasio[o.platform] ? "Estimasi" : "Belum cair";
    }
    const pot = potongan.reduce((n, p) => n + p.amount, 0);
    out.push({ tgl: tglRekap(o), ref: o.orderSn, channel: ch, metode: o.payment ?? ch, kotor: o.total, potongan: potongan.filter((p) => p.amount), bersih: o.total - pot, status });
  }
  return out.sort((a, b) => a.tgl.getTime() - b.tgl.getTime());
}

/** Rata-rata potongan per marketplace dari pesanan 90 hari terakhir yang sudah cair → estimasi yang belum cair. */
async function rasioPotongan(): Promise<Record<string, number>> {
  const rows = await prisma.marketplaceOrder.groupBy({
    by: ["platform"],
    where: { netAmount: { not: null }, total: { gt: 0 }, orderedAt: { gte: new Date(Date.now() - 90 * 86_400_000) }, shopId: { not: "demo" } },
    _sum: { total: true, netAmount: true },
  });
  return Object.fromEntries(rows.map((r) => [r.platform, r._sum.total ? Math.max(0, 1 - (r._sum.netAmount ?? 0) / r._sum.total) : 0]));
}

/** Ringkasan per channel. */
export function ringkas(rows: Trx[]) {
  const m = new Map<string, { channel: string; kotor: number; potongan: number; bersih: number; n: number; estimasi: number }>();
  for (const r of rows) {
    const x = m.get(r.channel) ?? { channel: r.channel, kotor: 0, potongan: 0, bersih: 0, n: 0, estimasi: 0 };
    x.kotor += r.kotor;
    x.potongan += r.kotor - r.bersih;
    x.bersih += r.bersih;
    x.n++;
    if (r.status !== "Cair") x.estimasi++;
    m.set(r.channel, x);
  }
  return [...m.values()].sort((a, b) => b.kotor - a.kotor);
}

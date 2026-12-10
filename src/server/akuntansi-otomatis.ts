// Jurnal otomatis dari transaksi Hub yang sudah final. Aman diulang: jurnal (sumber, refId) diganti, tidak dobel.
import { prisma } from "@/server/db";
import { kategori } from "@/lib/pos-rules";
import { jurnalJual, jurnalKeluar, jurnalSetor, jurnalMpFee, jurnalMpCair, jurnalTerima, kota, type Hasil } from "@/lib/akuntansi/aturan";
import { simpanJurnal, petaSemua, jadiPeta, modalPerSku, mulaiBuku, setSetting } from "@/server/akuntansi";

export const SUMBER = {
  JUAL: "Penjualan (nota kasir & online ACC Finance)",
  BELI: "Input Pembelian / pengeluaran kas (ACC)",
  SETOR: "Setor tunai kasir",
  MP_FEE: "Potongan marketplace (settlement)",
  MP_CAIR: "Dana marketplace cair ke bank",
  TERIMA: "Barang lolos QC masuk stok",
} as const;
export type Sumber = keyof typeof SUMBER;

export type Laporan = { dibuat: number; dilewati: number; gagal: string[]; kurang: Record<string, number>; tanpaModal: string[] };

export async function posting(opt: { dari: Date; sampai: Date; sumber: Sumber[]; cabang?: string | null; userId: string }): Promise<Laporan> {
  const mulai = await mulaiBuku();
  if (!mulai) throw new Error("Impor neraca percobaan Accurate dulu.");
  const dari = opt.dari < mulai ? mulai : opt.dari;
  const tgl = { gte: dari, lte: opt.sampai };
  const peta = jadiPeta(await petaSemua());
  const lap: Laporan = { dibuat: 0, dilewati: 0, gagal: [], kurang: {}, tanpaModal: [] };
  const tanpa = new Set<string>();
  const cabangCocok = (b: string | null | undefined) => !opt.cabang || kota(b) === opt.cabang;

  const simpan = async (sumber: Sumber, refId: string, h: Hasil) => {
    if (!h.draft) {
      lap.dilewati++;
      for (const k of h.kurang) lap.kurang[k] = (lap.kurang[k] ?? 0) + 1;
      return;
    }
    try {
      await simpanJurnal({ ...h.draft, sumber, refId, userId: opt.userId });
      lap.dibuat++;
    } catch (e) {
      lap.gagal.push(`${sumber} ${refId}: ${(e as Error).message}`);
    }
  };

  if (opt.sumber.includes("JUAL")) {
    const modal = await modalPerSku();
    const rows = await prisma.salesReport.findMany({
      where: { approvedAt: { not: null }, soldAt: tgl },
      select: { id: true, notaNo: true, soldAt: true, branchName: true, channel: true, subtotal: true, grandTotal: true, payments: true, items: true },
    });
    for (const r of rows) {
      if (!cabangCocok(r.branchName)) continue;
      const items = ((r.items as { sku?: string; name?: string; qty?: number }[] | null) ?? []).map((i) => ({ sku: i.sku ?? null, name: String(i.name ?? ""), qty: Number(i.qty) || 0, kategori: kategori(String(i.name ?? "")) }));
      const payments = ((r.payments as { method?: string; amount?: number }[] | null) ?? []).map((p) => ({ method: String(p.method ?? "Lain"), amount: Number(p.amount) || 0 }));
      const h = jurnalJual({ ...r, payments, items }, peta, (sku) => modal.get(sku.trim().toLowerCase()) ?? null);
      h.tanpaModal.forEach((s) => tanpa.add(s));
      await simpan("JUAL", r.id, h);
    }
  }
  if (opt.sumber.includes("BELI")) {
    const rows = await prisma.cashout.findMany({ where: { approvedAt: { not: null }, spentAt: tgl }, select: { id: true, spentAt: true, amount: true, description: true, category: true, source: true, branchName: true } });
    for (const r of rows) if (cabangCocok(r.branchName)) await simpan("BELI", r.id, jurnalKeluar(r, peta));
  }
  if (opt.sumber.includes("SETOR")) {
    const rows = await prisma.cashDeposit.findMany({ where: { depositedAt: tgl }, select: { id: true, depositedAt: true, amount: true, branchName: true } });
    for (const r of rows) if (cabangCocok(r.branchName)) await simpan("SETOR", r.id, jurnalSetor(r, peta));
  }
  if (!opt.cabang && opt.sumber.includes("MP_FEE")) {
    const rows = await prisma.marketplacePayout.findMany({ where: { paidAt: tgl, shopId: { not: "demo" } }, select: { id: true, platform: true, refId: true, fee: true, adjustment: true, paidAt: true } });
    for (const r of rows) await simpan("MP_FEE", r.id, jurnalMpFee(r, peta));
  }
  if (!opt.cabang && opt.sumber.includes("MP_CAIR")) {
    const rows = await prisma.marketplaceTransfer.findMany({ where: { status: "PAID", paidTime: tgl }, select: { id: true, platform: true, paymentId: true, amount: true, paidTime: true } });
    for (const r of rows) await simpan("MP_CAIR", r.id, jurnalMpCair({ ...r, paidTime: r.paidTime! }, peta));
  }
  if (!opt.cabang && opt.sumber.includes("TERIMA")) {
    const rows = await prisma.rawProduct.findMany({ where: { status: "STOCK", qcAt: tgl }, select: { batchId: true, name: true, qty: true, unitPrice: true, currency: true, supplier: true, qcAt: true } });
    const batch = new Map<string, typeof rows>();
    for (const r of rows) batch.set(r.batchId, [...(batch.get(r.batchId) ?? []), r]);
    for (const [id, b] of batch) {
      if (b.some((x) => x.currency !== "IDR")) {
        lap.kurang[`kurs ${b[0].currency} (nota luar negeri, bukukan manual)`] = (lap.kurang[`kurs ${b[0].currency} (nota luar negeri, bukukan manual)`] ?? 0) + 1;
        lap.dilewati++;
        continue;
      }
      const qcAt = b.reduce((m, x) => (x.qcAt! > m ? x.qcAt! : m), b[0].qcAt!);
      await simpan("TERIMA", id, jurnalTerima({ batchId: id, supplier: b[0].supplier, qcAt, items: b.map((x) => ({ nilai: x.unitPrice * x.qty, kategori: kategori(x.name) })) }, peta));
    }
  }

  lap.tanpaModal = [...tanpa].slice(0, 200);
  await setSetting("posting:terakhir", JSON.stringify({ at: new Date().toISOString(), ...lap, tanpaModalJumlah: tanpa.size }));
  return lap;
}

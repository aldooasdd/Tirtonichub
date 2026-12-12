// Jurnal otomatis dari transaksi Hub yang sudah final. Aman diulang: jurnal (sumber, refId) diganti, tidak dobel.
import { prisma } from "@/server/db";
import { kategori } from "@/lib/pos-rules";
import { jurnalJual, jurnalKeluar, jurnalSetor, jurnalMpFee, jurnalMpCair, jurnalTerima, jurnalPesanan, jurnalReturKasir, jurnalStok, kota, susutBulan, type Hasil, type Baris } from "@/lib/akuntansi/aturan";
import { simpanJurnal, petaSemua, jadiPeta, modalPerSku, mulaiBuku, setSetting, getSetting, n, tglWib, akhirHari } from "@/server/akuntansi";
import { METODE_MDR } from "@/lib/rekening";

/** MDR QRIS Midtrans bawaan (persen); Finance ubah di Jurnal Otomatis (AkSetting "mdr:QRIS"). Debit/Kredit EDC bawaan 0 ("mdr:Debit BCA" dst). */
export const MDR_QRIS = "0.7";

export const SUMBER = {
  JUAL: "Penjualan (nota kasir & online ACC Finance)",
  BELI: "Input Pembelian / pengeluaran kas (ACC)",
  SETOR: "Setor tunai kasir",
  MP_FEE: "Potongan marketplace (settlement)",
  MP_CAIR: "Dana marketplace cair ke bank",
  TERIMA: "Barang lolos QC masuk stok",
  PESANAN: "Pesanan Shopee, Tokopedia & tirtonic.com selesai",
  RETUR_KASIR: "Retur di kasir (refund)",
  RETUR_JUAL: "Retur dari pembeli (WMS)",
  RETUR_BELI: "Retur ke supplier (WMS)",
  OPNAME: "Stock opname disetujui",
  TRANSFER: "Transfer barang antar gudang",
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
      await simpanJurnal({ ...h.draft, sumber, refId, userId: opt.userId || null });
      lap.dibuat++;
    } catch (e) {
      lap.gagal.push(`${sumber} ${refId}: ${(e as Error).message}`);
    }
  };

  if (opt.sumber.includes("JUAL")) {
    const modal = await modalPerSku();
    const mdr: Record<string, number> = {};
    for (const m of METODE_MDR) mdr[m] = (Number((await getSetting(`mdr:${m}`)) ?? (m === "QRIS" ? MDR_QRIS : "0")) || 0) / 100;
    const rows = await prisma.salesReport.findMany({
      where: { approvedAt: { not: null }, soldAt: tgl },
      select: { id: true, notaNo: true, soldAt: true, branchName: true, channel: true, subtotal: true, grandTotal: true, payments: true, items: true },
    });
    for (const r of rows) {
      if (!cabangCocok(r.branchName)) continue;
      const items = ((r.items as { sku?: string; name?: string; qty?: number }[] | null) ?? []).map((i) => ({ sku: i.sku ?? null, name: String(i.name ?? ""), qty: Number(i.qty) || 0, kategori: kategori(String(i.name ?? "")) }));
      const payments = ((r.payments as { method?: string; amount?: number }[] | null) ?? []).map((p) => ({ method: String(p.method ?? "Lain"), amount: Number(p.amount) || 0 }));
      const h = jurnalJual({ ...r, payments, items }, peta, (sku) => modal.get(sku.trim().toLowerCase()) ?? null, mdr);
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

  const butuhStok = (["PESANAN", "RETUR_KASIR", "RETUR_JUAL", "RETUR_BELI", "OPNAME", "TRANSFER"] as Sumber[]).some((x) => opt.sumber.includes(x));
  if (butuhStok) {
    const modal = await modalPerSku();
    const harga = (sku: string | null | undefined) => (sku ? modal.get(sku.trim().toLowerCase()) ?? null : null);
    const cabang = new Map((await prisma.branch.findMany({ select: { id: true, name: true } })).map((b) => [b.id, b.name]));
    const nilai = (sku: string, nama: string, qty: number) => {
      const m = harga(sku);
      if (m == null) tanpa.add(sku || nama);
      return { sku, name: nama, qty, kategori: kategori(nama), nilai: m == null ? 0 : Math.round(m * qty * 100) / 100 };
    };
    const modalFn = (sku: string) => harga(sku);

    if (!opt.cabang && opt.sumber.includes("PESANAN")) {
      // tirtonic.com tidak membawa SKU di pesanan → cocokkan lewat nama listing web.
      const web = new Map<string, string>();
      for (const i of await prisma.marketplaceItem.findMany({ where: { platform: "WEBSITE", purgedAt: null }, select: { name: true, variant: true, sku: true, localSku: true } })) {
        const sku = i.localSku ?? i.sku;
        if (!sku) continue;
        web.set(i.name.toLowerCase(), sku);
        if (i.variant) web.set(`${i.name} - ${i.variant}`.toLowerCase(), sku);
      }
      const rows = await prisma.marketplaceOrder.findMany({ where: { status: "COMPLETED", updatedAtMp: tgl, shopId: { not: "demo" } }, select: { id: true, platform: true, orderSn: true, total: true, updatedAtMp: true, items: true } });
      for (const o of rows) {
        const items = ((o.items as { name?: string; sku?: string | null; qty?: number }[] | null) ?? []).map((i) => {
          const name = String(i.name ?? "");
          return { sku: i.sku || web.get(name.toLowerCase()) || null, name, qty: Number(i.qty) || 0, kategori: kategori(name) };
        });
        const h = jurnalPesanan({ platform: o.platform, orderSn: o.orderSn, total: o.total, at: o.updatedAtMp, items }, peta, modalFn);
        h.tanpaModal.forEach((x) => tanpa.add(x));
        await simpan("PESANAN", o.id, h);
      }
    }
    if (opt.sumber.includes("RETUR_KASIR")) {
      const rows = await prisma.posApproval.findMany({ where: { kind: "RETUR", status: { in: ["SETUJU", "DIPAKAI"] }, decidedAt: tgl } });
      for (const r of rows) {
        const cab = cabang.get(r.branchId) ?? null;
        if (!cabangCocok(cab)) continue;
        const d = r.data as { notaNo?: string; refund?: number; method?: string; lines?: { sku: string; name: string; qty: number }[] };
        const h = jurnalReturKasir({ at: r.decidedAt!, cabang: cab, notaNo: d.notaNo ?? null, refund: Number(d.refund) || 0, method: d.method ?? "Tunai", items: (d.lines ?? []).map((l) => ({ sku: l.sku, name: l.name, qty: l.qty, kategori: kategori(l.name) })) }, peta, modalFn);
        h.tanpaModal.forEach((x) => tanpa.add(x));
        await simpan("RETUR_KASIR", r.id, h);
      }
    }
    for (const jenis of ["RETUR_JUAL", "RETUR_BELI"] as const) {
      if (!opt.sumber.includes(jenis)) continue;
      // Retur kasir sudah dibukukan lewat RETUR_KASIR (dokumennya juga tercatat di WMS) → dilewati di sini.
      const rows = await prisma.wmsDok.findMany({ where: { jenis, at: tgl, ...(jenis === "RETUR_JUAL" ? { NOT: { pihak: "Pembeli (kasir)" } } : {}) } });
      for (const d of rows) {
        const cab = cabang.get(d.branchId) ?? null;
        if (!cabangCocok(cab)) continue;
        const items = ((d.items as { sku: string; nama: string; qty: number; rusak?: number }[]) ?? []).map((i) => nilai(i.sku, i.nama, jenis === "RETUR_JUAL" ? i.qty - (i.rusak ?? 0) : i.qty));
        await simpan(jenis, d.id, jurnalStok({ jenis, at: d.at, cabang: cab, ket: `${jenis === "RETUR_JUAL" ? "Retur dari pembeli" : "Retur ke supplier"}${d.pihak ? ` ${d.pihak}` : ""} ${d.no}`, items }, peta));
      }
    }
    if (opt.sumber.includes("OPNAME")) {
      const rows = await prisma.opname.findMany({ where: { status: "DISETUJUI", disetujuiAt: tgl }, include: { items: { where: { dihitung: true } } } });
      for (const o of rows) {
        const cab = cabang.get(o.branchId) ?? null;
        if (!cabangCocok(cab)) continue;
        const items = o.items.filter((i) => i.fisik !== i.sistem).map((i) => nilai(i.sku, i.nama, i.fisik - i.sistem));
        await simpan("OPNAME", o.id, jurnalStok({ jenis: "OPNAME", at: o.disetujuiAt!, cabang: cab, ket: `Stock opname ${o.no}`, items }, peta));
      }
    }
    if (opt.sumber.includes("TRANSFER")) {
      const rows = await prisma.transfer.findMany({ where: { status: { in: ["DITERIMA", "SELISIH"] }, diterimaAt: tgl }, include: { items: true } });
      for (const t of rows) {
        const dari = cabang.get(t.dariId) ?? null, ke = cabang.get(t.keId) ?? null;
        if (opt.cabang && !cabangCocok(dari) && !cabangCocok(ke)) continue;
        const items = t.items.map((i) => nilai(i.sku, i.nama, i.qtyTerima ?? i.qtyKirim));
        await simpan("TRANSFER", t.id, jurnalStok({ jenis: "TRANSFER", at: t.diterimaAt!, cabang: dari ? kota(dari) : null, ke: ke ? kota(ke) : null, ket: `Transfer ${t.no} ${kota(dari)} → ${kota(ke)}`, items }, peta));
      }
    }
  }

  lap.tanpaModal = [...tanpa].slice(0, 200);
  await setSetting("posting:terakhir", JSON.stringify({ at: new Date().toISOString(), ...lap, tanpaModalJumlah: tanpa.size }));
  return lap;
}

/** Penyusutan aset satu bulan (YYYY-MM). Aman diulang. Dipakai tombol Aset Tetap & posting malam. */
export async function susutkan(bulan: string, userId: string | null) {
  const [y, m] = bulan.split("-").map(Number);
  const akhir = new Date(Date.UTC(y, m, 0));
  const aset = await prisma.akAset.findMany({ where: { aktif: true } });
  const baris: Baris[] = [];
  for (const a of aset) {
    const s = susutBulan({ harga: n(a.harga), nilaiSisa: n(a.nilaiSisa), umurBulan: a.umurBulan, tglPakai: a.tglPakai }, akhir);
    if (s > 0) baris.push({ akun: a.akunBeban, debit: s, kredit: 0, ket: a.nama.slice(0, 80) }, { akun: a.akunAkum, debit: 0, kredit: s, ket: a.nama.slice(0, 80) });
  }
  if (!baris.length) return false;
  await simpanJurnal({ tanggal: akhirHari(akhir.toISOString().slice(0, 10)), ket: `Penyusutan & amortisasi ${bulan}`, sumber: "PENYUSUTAN", refId: bulan, baris, userId });
  return true;
}

/** Posting otomatis tiap malam (≥ 23.00 WIB, sekali sehari): semua sumber 7 hari terakhir (menangkap ACC yang telat),
 *  plus penyusutan bulan lalu di awal bulan. Aman diulang karena jurnal (sumber, refId) diganti, tidak dobel. */
export async function postingMalam(now = new Date()) {
  const wib = new Date(now.getTime() + 7 * 3600_000);
  if (wib.getUTCHours() < 23) return;
  const hari = tglWib(now);
  if ((await getSetting("posting:malam")) === hari) return;
  await setSetting("posting:malam", hari);
  if (!(await mulaiBuku())) return;
  try {
    await posting({ dari: new Date(now.getTime() - 7 * 86_400_000), sampai: now, sumber: Object.keys(SUMBER) as Sumber[], userId: "" });
    // Penyusutan bulan lalu (ditolak sendiri bila sebelum tanggal saldo awal).
    const lalu = new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
    await susutkan(lalu, null).catch(() => null);
  } catch (e) {
    console.error("[akuntansi] posting malam", e instanceof Error ? e.message : e);
  }
}

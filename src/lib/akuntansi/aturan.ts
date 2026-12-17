// Aturan akuntansi murni (tanpa DB): pengelompokan akun, jurnal otomatis dari transaksi Hub, penyusutan.
// Saldo = debit − kredit (akun kredit bersaldo negatif, sama seperti ekspor Accurate).

export type Baris = { akun: string; debit: number; kredit: number; ket?: string };
export type Draft = { tanggal: Date; ket: string; cabang?: string | null; baris: Baris[] };

export const r2 = (n: number) => Math.round(n * 100) / 100;

/** Jurnal seimbang & tidak kosong. Baris nol dibuang, baris debit+kredit di akun sama digabung. */
export function rapikan(baris: Baris[]): Baris[] {
  const m = new Map<string, Baris>();
  for (const b of baris) {
    const k = `${b.akun}|${b.ket ?? ""}`;
    const x = m.get(k) ?? { akun: b.akun, debit: 0, kredit: 0, ket: b.ket };
    x.debit += b.debit;
    x.kredit += b.kredit;
    m.set(k, x);
  }
  return [...m.values()]
    .map((b) => {
      const n = r2(b.debit - b.kredit);
      return { ...b, debit: n > 0 ? n : 0, kredit: n < 0 ? -n : 0 };
    })
    .filter((b) => b.debit || b.kredit);
}
export const selisih = (baris: Baris[]) => r2(baris.reduce((s, b) => s + b.debit - b.kredit, 0));

// ---- Kelompok akun (tipe Accurate) ----
export const KELOMPOK = {
  aset: ["BANK", "AREC", "INTR", "OCAS", "FASS", "DEPR"],
  kewajiban: ["APAY", "OCLY", "LTLY"],
  ekuitas: ["EQTY"],
  pendapatan: ["REVE"],
  hpp: ["COGS"],
  beban: ["EXPS"],
  pendapatanLain: ["OINC"],
  bebanLain: ["OEXP"],
} as const;
export const TIPE_LABEL: Record<string, string> = {
  BANK: "Kas & Bank", AREC: "Piutang", INTR: "Persediaan", OCAS: "Aset Lancar Lainnya", FASS: "Aset Tetap", DEPR: "Akumulasi Penyusutan",
  APAY: "Utang Usaha", OCLY: "Kewajiban Lancar Lainnya", LTLY: "Kewajiban Jangka Panjang", EQTY: "Ekuitas",
  REVE: "Pendapatan", COGS: "Beban Pokok Penjualan", EXPS: "Beban Operasional", OINC: "Pendapatan Lain", OEXP: "Beban Lain",
};
const LABA_RUGI = new Set<string>([...KELOMPOK.pendapatan, ...KELOMPOK.hpp, ...KELOMPOK.beban, ...KELOMPOK.pendapatanLain, ...KELOMPOK.bebanLain]);
export const isLabaRugi = (tipe: string) => LABA_RUGI.has(tipe);

export type AkunSaldo = { kode: string; nama: string; tipe: string; saldo: number };

/** Laba rugi dari saldo/mutasi akun laba-rugi. Angka positif = untung. */
export function labaRugi(akun: AkunSaldo[]) {
  const jumlah = (tipe: readonly string[]) => r2(akun.filter((a) => tipe.includes(a.tipe)).reduce((s, a) => s + a.saldo, 0));
  const pendapatan = -jumlah(KELOMPOK.pendapatan);
  const hpp = jumlah(KELOMPOK.hpp);
  const beban = jumlah(KELOMPOK.beban);
  const lainMasuk = -jumlah(KELOMPOK.pendapatanLain);
  const lainKeluar = jumlah(KELOMPOK.bebanLain);
  const kotor = r2(pendapatan - hpp);
  const usaha = r2(kotor - beban);
  return { pendapatan, hpp, kotor, beban, usaha, lainMasuk, lainKeluar, bersih: r2(usaha + lainMasuk - lainKeluar) };
}

/** Neraca: aset = kewajiban + ekuitas (+ laba berjalan dari semua akun laba rugi). */
export function neraca(akun: AkunSaldo[]) {
  const jumlah = (tipe: readonly string[]) => r2(akun.filter((a) => tipe.includes(a.tipe)).reduce((s, a) => s + a.saldo, 0));
  const aset = jumlah(KELOMPOK.aset);
  const kewajiban = -jumlah(KELOMPOK.kewajiban);
  const ekuitas = -jumlah(KELOMPOK.ekuitas);
  const labaBerjalan = labaRugi(akun.filter((a) => isLabaRugi(a.tipe))).bersih;
  return { aset, kewajiban, ekuitas, labaBerjalan, selisih: r2(aset - kewajiban - ekuitas - labaBerjalan) };
}

// ---- Peta akun: kunci transaksi → kode akun (diisi Finance di halaman Jurnal Otomatis) ----
export type Peta = (kunci: string) => string | null;

/** Kunci peta dengan cadangan: "bayar:Tunai:Jogja" → coba itu, lalu "bayar:Tunai". */
export function cari(peta: Peta, ...kunci: string[]): { akun: string | null; kunci: string } {
  for (const k of kunci) {
    const a = peta(k);
    if (a) return { akun: a, kunci: k };
  }
  return { akun: null, kunci: kunci[0] };
}

export type Hasil = { draft: Draft | null; kurang: string[] };

function jadi(d: Draft, kurang: string[]): Hasil {
  if (kurang.length) return { draft: null, kurang };
  const baris = rapikan(d.baris);
  if (!baris.length) return { draft: null, kurang: [] };
  if (selisih(baris)) return { draft: null, kurang: [`tidak seimbang ${selisih(baris)}`] };
  return { draft: { ...d, baris }, kurang: [] };
}

/** Nama cabang pendek: "Tirtonic Cabang Jogja" → "Jogja". */
export const kota = (s: string | null | undefined) => (s ?? "").replace(/^Tirtonic\s+(Cabang\s+)?/i, "").trim() || "-";

export type Jual = {
  notaNo: string | null; soldAt: Date; branchName: string | null; channel: string;
  subtotal: number; grandTotal: number; payments: { method: string; amount: number }[];
  items: { sku?: string | null; name: string; qty: number; kategori: string; total?: number }[];
};

/** Akun persediaan: per kategori per gudang bila Finance memetakannya, lalu per kategori, lalu umum. */
export const persediaan = (peta: Peta, kategori: string, cab?: string | null) => cari(peta, ...(cab ? [`persediaan:${kategori}:${cab}`] : []), `persediaan:${kategori}`, "persediaan");

/** HPP barang keluar/kembali: debit HPP & kredit persediaan (arah = 1), atau sebaliknya (arah = -1). */
function barisHpp(items: { sku?: string | null; name: string; qty: number; kategori: string }[], peta: Peta, modal: (sku: string) => number | null, cab: string | null, arah: 1 | -1, kurang: string[]) {
  const baris: Baris[] = [];
  const tanpaModal: string[] = [];
  const hpp = cari(peta, "hpp");
  for (const it of items) {
    if (it.kategori === "Jasa") continue;
    const m = it.sku ? modal(it.sku) : null;
    if (m == null) {
      tanpaModal.push(it.sku || it.name);
      continue;
    }
    const n = r2(m * it.qty);
    const p = persediaan(peta, it.kategori, cab);
    if (!p.akun) kurang.push(p.kunci);
    if (!hpp.akun) kurang.push(hpp.kunci);
    baris.push({ akun: hpp.akun ?? "", debit: arah > 0 ? n : 0, kredit: arah > 0 ? 0 : n }, { akun: p.akun ?? "", debit: arah > 0 ? 0 : n, kredit: arah > 0 ? n : 0 });
  }
  return { baris, tanpaModal };
}

/** Penjualan (nota kasir / penjualan online yang sudah ACC Finance). HPP dari harga modal Hub per SKU.
 *  mdr = potongan per metode (pecahan, mis. { QRIS: 0.007, "Kredit BCA": 0.018 }; angka = QRIS saja):
 *  rekening dapat bersih, selisih ke beban admin bank. */
export function jurnalJual(j: Jual, peta: Peta, modal: (sku: string) => number | null, mdr: number | Record<string, number> = 0): Hasil & { tanpaModal: string[] } {
  const tarif = typeof mdr === "number" ? { QRIS: mdr } : mdr;
  const kurang: string[] = [];
  const baris: Baris[] = [];
  const cab = kota(j.branchName);
  const ambil = (...k: string[]) => {
    const r = cari(peta, ...k);
    if (!r.akun) kurang.push(r.kunci);
    return r.akun ?? "";
  };
  const bruto = j.subtotal > 0 ? j.subtotal : j.grandTotal;
  const diskon = r2(bruto - j.grandTotal);
  let dibayar = 0;
  for (const p of j.payments) {
    if (!p.amount) continue;
    dibayar += p.amount;
    const fee = r2(p.amount * (tarif[p.method] ?? 0));
    baris.push({ akun: ambil(`bayar:${p.method}:${cab}`, `bayar:${p.method}`), debit: p.amount - fee, kredit: 0 });
    if (fee) baris.push({ akun: ambil("adminbank"), debit: fee, kredit: 0 });
  }
  if (diskon > 0) baris.push({ akun: ambil("diskon"), debit: diskon, kredit: 0 });
  const kurangBayar = r2(j.grandTotal - dibayar);
  if (kurangBayar) baris.push({ akun: ambil("piutang"), debit: kurangBayar, kredit: 0 }); // negatif → kredit (lebih bayar)
  // Jasa (pasang senar) → pendapatan jasa; sisanya penjualan barang.
  const jasa = Math.min(bruto, r2(j.items.filter((i) => i.kategori === "Jasa").reduce((s, i) => s + (i.total ?? 0), 0)));
  if (jasa > 0) baris.push({ akun: ambil("penjualan:Jasa", "penjualan"), debit: 0, kredit: jasa });
  baris.push({ akun: ambil("penjualan"), debit: 0, kredit: r2(bruto - jasa) });
  const h = barisHpp(j.items, peta, modal, cab, 1, kurang);
  baris.push(...h.baris);
  const tanpaModal = h.tanpaModal;
  const ket = `Penjualan ${j.channel === "online" ? "online" : cab} ${j.notaNo ?? ""}`.trim();
  return { ...jadi({ tanggal: j.soldAt, ket, cabang: cab, baris }, [...new Set(kurang)]), tanpaModal };
}

export type Keluar = { spentAt: Date; amount: number; description: string; category: string | null; source: string; branchName: string | null };
/** Pengeluaran / pembelian kas (Input Pembelian) yang sudah ACC. */
export function jurnalKeluar(k: Keluar, peta: Peta): Hasil {
  const cab = kota(k.branchName);
  const beban = cari(peta, `beban:${k.category ?? "-"}`, "beban:lain");
  // AKUN:<kode> = rekening persis yang dipilih; MANDIRI/BCA/BRI = data lama lewat peta.
  const kas = k.source.startsWith("AKUN:") ? { akun: k.source.slice(5), kunci: k.source } : k.source === "KASIR" ? cari(peta, `bayar:Tunai:${cab}`, "bayar:Tunai") : cari(peta, `bank:${k.source}`);
  const kurang = [beban, kas].filter((x) => !x.akun).map((x) => x.kunci);
  return jadi({ tanggal: k.spentAt, ket: `${k.category ?? "Pengeluaran"}: ${k.description}`.slice(0, 200), cabang: cab, baris: [
    { akun: beban.akun ?? "", debit: k.amount, kredit: 0 },
    { akun: kas.akun ?? "", debit: 0, kredit: k.amount },
  ] }, kurang);
}

/** Setor tunai kasir ke bank. */
export function jurnalSetor(s: { depositedAt: Date; amount: number; branchName: string }, peta: Peta): Hasil {
  const cab = kota(s.branchName);
  const bank = cari(peta, `setor:${cab}`, "setor");
  const kas = cari(peta, `bayar:Tunai:${cab}`, "bayar:Tunai");
  const kurang = [bank, kas].filter((x) => !x.akun).map((x) => x.kunci);
  return jadi({ tanggal: s.depositedAt, ket: `Setor tunai ${cab}`, cabang: cab, baris: [
    { akun: bank.akun ?? "", debit: s.amount, kredit: 0 },
    { akun: kas.akun ?? "", debit: 0, kredit: s.amount },
  ] }, kurang);
}

/** Potongan marketplace per settlement (penjualan kotornya sudah masuk dari penjualan online). */
export function jurnalMpFee(p: { platform: string; refId: string; fee: number; adjustment: number; paidAt: Date }, peta: Peta): Hasil {
  const mp = cari(peta, `mp:${p.platform}`);
  const fee = cari(peta, `mpfee:${p.platform}`);
  const adj = cari(peta, "mpadj");
  const baris: Baris[] = [
    { akun: fee.akun ?? "", debit: p.fee, kredit: 0 },
    { akun: mp.akun ?? "", debit: 0, kredit: p.fee },
  ];
  if (p.adjustment) baris.push({ akun: mp.akun ?? "", debit: p.adjustment, kredit: 0 }, { akun: adj.akun ?? "", debit: 0, kredit: p.adjustment });
  const kurang = [mp, fee, ...(p.adjustment ? [adj] : [])].filter((x) => !x.akun).map((x) => x.kunci);
  return jadi({ tanggal: p.paidAt, ket: `Potongan ${p.platform} ${p.refId}`, baris }, kurang);
}

/** Dana marketplace cair ke rekening bank. */
export function jurnalMpCair(t: { platform: string; paymentId: string; amount: number; paidTime: Date }, peta: Peta): Hasil {
  const mp = cari(peta, `mp:${t.platform}`);
  const bank = cari(peta, `cair:${t.platform}`);
  const kurang = [mp, bank].filter((x) => !x.akun).map((x) => x.kunci);
  return jadi({ tanggal: t.paidTime, ket: `Dana ${t.platform} cair ${t.paymentId}`, baris: [
    { akun: bank.akun ?? "", debit: t.amount, kredit: 0 },
    { akun: mp.akun ?? "", debit: 0, kredit: t.amount },
  ] }, kurang);
}

/** Barang lolos QC masuk stok: persediaan bertambah, utang pembelian belum ditagih (faktur menyusul). */
export function jurnalTerima(b: { batchId: string; supplier: string | null; qcAt: Date; cabang?: string | null; items: { nilai: number; kategori: string }[] }, peta: Peta): Hasil {
  const kurang: string[] = [];
  const baris: Baris[] = [];
  const belum = cari(peta, "belumtagih");
  if (!belum.akun) kurang.push(belum.kunci);
  let total = 0;
  for (const it of b.items) {
    const p = persediaan(peta, it.kategori, b.cabang);
    if (!p.akun) kurang.push(p.kunci);
    baris.push({ akun: p.akun ?? "", debit: it.nilai, kredit: 0 });
    total += it.nilai;
  }
  baris.push({ akun: belum.akun ?? "", debit: 0, kredit: r2(total) });
  return jadi({ tanggal: b.qcAt, ket: `Barang masuk${b.supplier ? ` dari ${b.supplier}` : ""}`, baris }, [...new Set(kurang)]);
}

type Barang = { sku?: string | null; name: string; qty: number; kategori: string };

/** Pesanan Shopee/Tokopedia/tirtonic.com yang selesai: piutang marketplace / saldo web vs penjualan, plus HPP.
 *  Hanya jalan bila "penjualan:<platform>" dipetakan (tidak dipetakan = pesanan ini sudah diinput manual di Penjualan Online). */
export function jurnalPesanan(o: { platform: string; orderSn: string; total: number; at: Date; items: Barang[] }, peta: Peta, modal: (sku: string) => number | null): Hasil & { tanpaModal: string[] } {
  const kurang: string[] = [];
  const jual = cari(peta, `penjualan:${o.platform}`);
  if (!jual.akun) return { draft: null, kurang: [jual.kunci], tanpaModal: [] };
  const mp = cari(peta, `mp:${o.platform}`);
  if (!mp.akun) kurang.push(mp.kunci);
  const h = barisHpp(o.items, peta, modal, null, 1, kurang);
  const nama = ({ WEBSITE: "tirtonic.com", SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia", BLIBLI: "Blibli" } as Record<string, string>)[o.platform] ?? o.platform;
  return {
    ...jadi({ tanggal: o.at, ket: `Penjualan ${nama} ${o.orderSn}`, baris: [{ akun: mp.akun ?? "", debit: o.total, kredit: 0 }, { akun: jual.akun, debit: 0, kredit: o.total }, ...h.baris] }, [...new Set(kurang)]),
    tanpaModal: h.tanpaModal,
  };
}

/** Retur di kasir (disetujui): uang dikembalikan, barang masuk stok lagi. */
export function jurnalReturKasir(r: { at: Date; cabang: string | null; notaNo: string | null; refund: number; method: string; items: Barang[] }, peta: Peta, modal: (sku: string) => number | null): Hasil & { tanpaModal: string[] } {
  const kurang: string[] = [];
  const cab = kota(r.cabang);
  const retur = cari(peta, "returjual");
  const kas = cari(peta, `bayar:${r.method}:${cab}`, `bayar:${r.method}`);
  for (const x of [retur, ...(r.refund ? [kas] : [])]) if (!x.akun) kurang.push(x.kunci);
  const h = barisHpp(r.items, peta, modal, cab, -1, kurang);
  const baris: Baris[] = [...(r.refund ? [{ akun: retur.akun ?? "", debit: r.refund, kredit: 0 }, { akun: kas.akun ?? "", debit: 0, kredit: r.refund }] : []), ...h.baris];
  return { ...jadi({ tanggal: r.at, ket: `Retur kasir ${cab} ${r.notaNo ?? ""}`.trim(), cabang: cab, baris }, [...new Set(kurang)]), tanpaModal: h.tanpaModal };
}

/** Gerak persediaan tanpa uang (dinilai harga modal):
 *  RETUR_JUAL barang kembali dari pembeli (persediaan vs HPP), RETUR_BELI ke supplier (persediaan vs utang belum ditagih),
 *  OPNAME selisih fisik (persediaan vs beban penyesuaian), TRANSFER antar gudang (hanya berjurnal bila persediaan dipetakan per gudang). */
export function jurnalStok(g: { jenis: "RETUR_JUAL" | "RETUR_BELI" | "OPNAME" | "TRANSFER"; at: Date; ket: string; cabang: string | null; ke?: string | null; items: (Barang & { nilai: number })[] }, peta: Peta): Hasil {
  const kurang: string[] = [];
  const baris: Baris[] = [];
  const lawanKunci = g.jenis === "RETUR_JUAL" ? "hpp" : g.jenis === "RETUR_BELI" ? "returbeli" : g.jenis === "OPNAME" ? "selisihstok" : null;
  const lawan = lawanKunci ? cari(peta, lawanKunci) : null;
  if (lawan && !lawan.akun) kurang.push(lawan.kunci);
  for (const it of g.items) {
    if (!it.nilai) continue;
    const p = persediaan(peta, it.kategori, g.cabang);
    if (!p.akun) kurang.push(p.kunci);
    // nilai positif = persediaan bertambah di gudang ini (retur jual, opname lebih); negatif = berkurang (retur beli, opname kurang, transfer keluar)
    const masuk = g.jenis === "RETUR_BELI" || g.jenis === "TRANSFER" ? -Math.abs(it.nilai) : it.nilai;
    baris.push({ akun: p.akun ?? "", debit: masuk > 0 ? masuk : 0, kredit: masuk < 0 ? -masuk : 0 });
    if (g.jenis === "TRANSFER") {
      const q = persediaan(peta, it.kategori, g.ke);
      if (!q.akun) kurang.push(q.kunci);
      baris.push({ akun: q.akun ?? "", debit: -masuk, kredit: 0 });
    } else baris.push({ akun: lawan?.akun ?? "", debit: masuk < 0 ? -masuk : 0, kredit: masuk > 0 ? masuk : 0 });
  }
  return jadi({ tanggal: g.at, ket: g.ket, cabang: g.cabang ? kota(g.cabang) : null, baris }, [...new Set(kurang)]);
}

// ---- Transaksi kas & bank cepat (form Finance) ----
export const KAS_JENIS = {
  TRANSFER: "Transfer antar rekening",
  DP: "Terima uang muka (DP) pelanggan",
  DP_PAKAI: "Uang muka dipakai saat pelunasan",
  REFUND: "Refund ke pelanggan",
  CASHBACK: "Cashback ke pelanggan",
  MASUK_LAIN: "Uang masuk lainnya (bunga, dll.)",
  KELUAR_LAIN: "Uang keluar lainnya (biaya admin, dll.)",
} as const;
export type KasJenis = keyof typeof KAS_JENIS;

/** kas = rekening yang dipakai; ke = rekening tujuan (transfer) atau akun lawan (masuk/keluar lain). biaya = biaya admin transfer. */
export function jurnalKas(k: { jenis: KasJenis; tanggal: Date; kas: string; ke?: string | null; jumlah: number; biaya?: number; ket?: string }, peta: Peta): Hasil {
  const kurang: string[] = [];
  const ambil = (kunci: string) => {
    const a = peta(kunci);
    if (!a) kurang.push(kunci);
    return a ?? "";
  };
  const j = k.jumlah;
  let baris: Baris[];
  if (k.jenis === "TRANSFER") {
    if (!k.ke) kurang.push("rekening tujuan");
    baris = [{ akun: k.ke ?? "", debit: j, kredit: 0 }, { akun: k.kas, debit: 0, kredit: j }];
    if (k.biaya) baris.push({ akun: ambil("adminbank"), debit: k.biaya, kredit: 0 }, { akun: k.kas, debit: 0, kredit: k.biaya });
  } else if (k.jenis === "DP") baris = [{ akun: k.kas, debit: j, kredit: 0 }, { akun: ambil("uangmuka"), debit: 0, kredit: j }];
  // Nota pelunasan dicatat lunas penuh di kasir → bagian yang sudah dibayar lewat DP dipindah dari kas ke uang muka.
  else if (k.jenis === "DP_PAKAI") baris = [{ akun: ambil("uangmuka"), debit: j, kredit: 0 }, { akun: k.kas, debit: 0, kredit: j }];
  else if (k.jenis === "REFUND") baris = [{ akun: ambil("refund"), debit: j, kredit: 0 }, { akun: k.kas, debit: 0, kredit: j }];
  else if (k.jenis === "CASHBACK") baris = [{ akun: ambil("cashback"), debit: j, kredit: 0 }, { akun: k.kas, debit: 0, kredit: j }];
  else {
    if (!k.ke) kurang.push("akun lawan");
    baris = k.jenis === "MASUK_LAIN" ? [{ akun: k.kas, debit: j, kredit: 0 }, { akun: k.ke ?? "", debit: 0, kredit: j }] : [{ akun: k.ke ?? "", debit: j, kredit: 0 }, { akun: k.kas, debit: 0, kredit: j }];
  }
  return jadi({ tanggal: k.tanggal, ket: `${KAS_JENIS[k.jenis]}${k.ket ? `: ${k.ket}` : ""}`.slice(0, 200), baris }, kurang);
}

// ---- Aset tetap: garis lurus per bulan ----
export type Aset = { harga: number; nilaiSisa: number; umurBulan: number; tglPakai: Date };
const bulanKe = (d: Date) => d.getUTCFullYear() * 12 + d.getUTCMonth();
export const susutBulanan = (a: Aset) => (a.umurBulan > 0 ? r2((a.harga - a.nilaiSisa) / a.umurBulan) : 0);
/** Akumulasi penyusutan s/d akhir bulan `per` (bulan pakai ikut dihitung, sama seperti Accurate). */
export function akumulasi(a: Aset, per: Date): number {
  const n = Math.min(a.umurBulan, Math.max(0, bulanKe(per) - bulanKe(a.tglPakai) + 1));
  return n >= a.umurBulan ? r2(a.harga - a.nilaiSisa) : r2(susutBulanan(a) * n);
}
/** Penyusutan satu bulan (0 bila belum dipakai / sudah habis). */
export const susutBulan = (a: Aset, bulan: Date) => r2(akumulasi(a, bulan) - akumulasi(a, new Date(Date.UTC(bulan.getUTCFullYear(), bulan.getUTCMonth(), 0))));

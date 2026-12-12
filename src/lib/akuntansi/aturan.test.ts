import { test } from "node:test";
import assert from "node:assert/strict";
import { jurnalJual, jurnalKeluar, jurnalTerima, rapikan, selisih, neraca, labaRugi, akumulasi, susutBulan, kota, type Peta } from "./aturan";
import { bacaNeraca, bacaFaktur, bacaPersediaan, kenali } from "./baca-accurate";

const PETA: Record<string, string> = { "bayar:Tunai:Jogja": "110110", "bayar:QRIS": "110122", penjualan: "400001", diskon: "400004", piutang: "110310", hpp: "5101", "persediaan:Raket": "110410", persediaan: "110401", belumtagih: "210203", "beban:Bensin": "600003", "bayar:Transfer BCA": "110115", adminbank: "720002", "bank:BCA": "110120" };
const peta: Peta = (k) => PETA[k] ?? null;
const debit = (b: { akun: string; debit: number }[], a: string) => b.filter((x) => x.akun === a).reduce((s, x) => s + x.debit, 0);
const kredit = (b: { akun: string; kredit: number }[], a: string) => b.filter((x) => x.akun === a).reduce((s, x) => s + x.kredit, 0);

test("penjualan kasir: split tunai+QRIS, diskon, HPP per kategori", () => {
  const h = jurnalJual({ notaNo: "JOG-1", soldAt: new Date(), branchName: "Tirtonic Cabang Jogja", channel: "offline", subtotal: 1_000_000, grandTotal: 900_000,
    payments: [{ method: "Tunai", amount: 400_000 }, { method: "QRIS", amount: 500_000 }],
    items: [{ sku: "R1", name: "Raket Yonex", qty: 1, kategori: "Raket" }, { sku: "X", name: "Kaos", qty: 2, kategori: "Apparel" }] }, peta, (s) => (s === "R1" ? 600_000 : null));
  assert.ok(h.draft);
  const b = h.draft.baris;
  assert.equal(selisih(b), 0);
  assert.equal(debit(b, "110110"), 400_000);
  assert.equal(debit(b, "400004"), 100_000);
  assert.equal(kredit(b, "400001"), 1_000_000);
  assert.equal(debit(b, "5101"), 600_000);
  assert.equal(kredit(b, "110410"), 600_000);
  assert.deepEqual(h.tanpaModal, ["X"]);
});

test("akun belum dipetakan → tidak dibukukan, kunci dilaporkan", () => {
  const h = jurnalJual({ notaNo: "1", soldAt: new Date(), branchName: "Solo", channel: "offline", subtotal: 0, grandTotal: 50_000, payments: [{ method: "Tunai", amount: 50_000 }], items: [] }, peta, () => null);
  assert.equal(h.draft, null);
  assert.deepEqual(h.kurang, ["bayar:Tunai:Solo"]);
});

test("pengeluaran kasir & barang masuk seimbang", () => {
  const k = jurnalKeluar({ spentAt: new Date(), amount: 25_000, description: "isi bensin", category: "Bensin", source: "KASIR", branchName: "Jogja" }, peta);
  assert.equal(kredit(k.draft!.baris, "110110"), 25_000);
  const t = jurnalTerima({ batchId: "b", supplier: "Yonex", qcAt: new Date(), items: [{ nilai: 1000, kategori: "Raket" }, { nilai: 500, kategori: "Bola" }] }, peta);
  assert.equal(kredit(t.draft!.baris, "210203"), 1500);
  assert.equal(debit(t.draft!.baris, "110401"), 500);
});

test("transfer ke rekening pilihan kasir & QRIS Midtrans dipotong MDR", () => {
  const h = jurnalJual({ notaNo: "JOG-2", soldAt: new Date(), branchName: "Jogja", channel: "offline", subtotal: 0, grandTotal: 300_000,
    payments: [{ method: "Transfer BCA", amount: 100_000 }, { method: "QRIS", amount: 200_000 }], items: [] }, peta, () => null, 0.007);
  const b = h.draft!.baris;
  assert.equal(selisih(b), 0);
  assert.equal(debit(b, "110115"), 100_000);
  assert.equal(debit(b, "110122"), 198_600);
  assert.equal(debit(b, "720002"), 1_400);
});

test("EDC: Kartu Kredit & Debit dipotong MDR per metode, rekening dapat bersih", () => {
  const P2 = { ...PETA, "bayar:Kredit BCA": "110121", "bayar:Debit BRI": "110130" };
  const h = jurnalJual({ notaNo: "JOG-3", soldAt: new Date(), branchName: "Jogja", channel: "offline", subtotal: 0, grandTotal: 300_000,
    payments: [{ method: "Kredit BCA", amount: 200_000 }, { method: "Debit BRI", amount: 100_000 }], items: [] }, (k) => P2[k as keyof typeof P2] ?? null, () => null, { "Kredit BCA": 0.018, "Debit BRI": 0.0015, QRIS: 0.007 });
  const b = h.draft!.baris;
  assert.equal(selisih(b), 0);
  assert.equal(debit(b, "110121"), 196_400);
  assert.equal(debit(b, "110130"), 99_850);
  assert.equal(debit(b, "720002"), 3_750);
  // tanpa MDR (bawaan 0) → bruto penuh, tanpa baris admin bank
  const n = jurnalJual({ notaNo: "JOG-4", soldAt: new Date(), branchName: "Jogja", channel: "offline", subtotal: 0, grandTotal: 50_000,
    payments: [{ method: "Kredit BCA", amount: 50_000 }], items: [] }, (k) => P2[k as keyof typeof P2] ?? null, () => null, { "Kredit BCA": 0 });
  assert.equal(debit(n.draft!.baris, "110121"), 50_000);
  assert.equal(debit(n.draft!.baris, "720002"), 0);
});

test("pengeluaran dari rekening persis (AKUN:) & data lama (BCA)", () => {
  const baru = jurnalKeluar({ spentAt: new Date(), amount: 50_000, description: "ongkir", category: "Bensin", source: "AKUN:110199", branchName: null }, peta);
  assert.equal(kredit(baru.draft!.baris, "110199"), 50_000);
  const lama = jurnalKeluar({ spentAt: new Date(), amount: 50_000, description: "ongkir", category: "Bensin", source: "BCA", branchName: null }, peta);
  assert.equal(kredit(lama.draft!.baris, "110120"), 50_000);
});

test("rapikan menggabung & membuang nol; neraca dan laba rugi", () => {
  assert.deepEqual(rapikan([{ akun: "A", debit: 10, kredit: 0 }, { akun: "A", debit: 0, kredit: 4 }, { akun: "B", debit: 0, kredit: 0 }]), [{ akun: "A", debit: 6, kredit: 0, ket: undefined }]);
  const akun = [
    { kode: "1", nama: "Kas", tipe: "BANK", saldo: 1000 },
    { kode: "2", nama: "Utang", tipe: "APAY", saldo: -300 },
    { kode: "3", nama: "Modal", tipe: "EQTY", saldo: -500 },
    { kode: "4", nama: "Penjualan", tipe: "REVE", saldo: -400 },
    { kode: "5", nama: "HPP", tipe: "COGS", saldo: 150 },
    { kode: "6", nama: "Gaji", tipe: "EXPS", saldo: 50 },
  ];
  assert.equal(labaRugi(akun).bersih, 200);
  assert.equal(neraca(akun).selisih, 0);
});

test("penyusutan garis lurus: bulan pakai ikut, berhenti di umur", () => {
  const a = { harga: 1200, nilaiSisa: 0, umurBulan: 12, tglPakai: new Date(Date.UTC(2026, 0, 15)) };
  assert.equal(akumulasi(a, new Date(Date.UTC(2026, 0, 31))), 100);
  assert.equal(susutBulan(a, new Date(Date.UTC(2026, 5, 30))), 100);
  assert.equal(akumulasi(a, new Date(Date.UTC(2030, 0, 1))), 1200);
  assert.equal(susutBulan(a, new Date(Date.UTC(2027, 1, 28))), 0);
  assert.equal(kota("Tirtonic Cabang Semarang"), "Semarang");
});

test("baca neraca percobaan & faktur Accurate (kolom geser antar halaman)", () => {
  const rows = [
    [null, "Neraca Percobaan"], [null, "Dari 01 Des 2026 s/d 10 Des 2026"],
    [null, null, "Kode", null, "Nama", null, "Saldo Akhir (Debit)", null, "Saldo Akhir (Kredit)"],
    [null, null, "1101", null, "Kas & Bank", null, 100, null, 0],
    [null, null, "    110110", null, "Kas", null, 100, null, 0],
    [null, "Kode", "Nama", "Saldo Akhir (Debit)", "Saldo Akhir (Kredit)"],
    [null, "    210101", "Utang", 0, 100],
  ];
  assert.equal(kenali(rows), "neraca");
  const n = bacaNeraca(rows);
  assert.equal(n.per?.toISOString().slice(0, 10), "2026-12-10");
  assert.deepEqual(n.saldo.map((s) => [s.kode, s.saldo]), [["110110", 100], ["210101", -100]]);
  const f = bacaFaktur([
    [null, "Faktur Belum Lunas"], [null, null, "Nomor #", "Tanggal", "Jatuh Tempo", "Total", "Utang"],
    [null, "Asics", "Asics"], [null, null, "PI.1", "2026-10-09", "2026-10-09", 500, 300], [null, null, null, null, null, 500, 300],
  ], "utang");
  assert.deepEqual(f.map((x) => [x.pihak, x.no, x.sisa]), [["Asics", "PI.1", 300]]);
});

test("baca nilai persediaan: ambil saldo akhir, lewati baris total", () => {
  const rows = [
    [null, "Nilai Persediaan"], [null, "Dari 01 Des 2026 s/d 10 Des 2026"],
    [null, "Nama Barang", "Kode Barang", "Saldo Awal", "Saldo Awal", "Saldo Akhir", "Saldo Akhir"],
    [null, "Nama Barang", "Kode Barang", "Kuantitas", "Nilai", "Kuantitas", "Nilai"],
    [null, "Senar A", "107484", 2, 100, 1, 50],
    [null, "Total Nama Barang", "Total Nama Barang", 2, 100, 1, 50],
  ];
  assert.equal(kenali(rows), "persediaan");
  assert.deepEqual(bacaPersediaan(rows).stok, [{ kode: "107484", nama: "Senar A", qty: 1, nilai: 50, hpp: 50 }]);
});

test("cocok nama: varian & angka wajib sama, nama mirip merek lain ditolak", async () => {
  const { siapkan, cocokkan } = await import("./cocok-nama");
  const idx = siapkan([
    { kode: "1", nama: "Grip Babolat Myover Tacky - Biru", hpp: 21000 },
    { kode: "2", nama: "Grip Babolat Myover Tacky - Hitam", hpp: 21000 },
    { kode: "3", nama: "Grip Ibuki ION Tacky - Biru", hpp: 20000 },
    { kode: "4", nama: "Raket Babolat Pure Drive - 100/300g", hpp: 2_000_000 },
  ]);
  const c = cocokkan({ sku: "s", nama: "Grip Tenis Babolat Myover Tacky Grip Tennis Overgrip Original", varian: "Warna: Biru" }, idx);
  assert.equal(c?.acc.kode, "1");
  assert.equal(c?.ragu, false);
  assert.equal(cocokkan({ sku: "s", nama: "Raket Tenis Babolat Pure Drive Racket", varian: "Berat: 285g" }, idx), null);
  const idx2 = siapkan([{ kode: "9", nama: "Raket Prince Beast x Smiley Green Limited Edition - 100/300gr", hpp: 1 }, { kode: "8", nama: "Senar Luxilon Alu Power Soft - 1.25mm", hpp: 1 }]);
  assert.equal(cocokkan({ sku: "s", nama: "Raket Tenis Prince Beast x Smiley Black Limited Edition Tennis Racket", varian: "Varian: 100/300gr" }, idx2), null);
  assert.equal(cocokkan({ sku: "s", nama: "Luxilon Alu Power (1.25mm)", varian: "1.25mm" }, idx2), null);
});

test("aturan baru: pesanan, retur kasir, stok, kas, jasa", async () => {
  const a = await import("./aturan");
  const P: Record<string, string> = { penjualan: "4", "penjualan:Jasa": "42", hpp: "5", persediaan: "14", "bayar:Tunai": "11", returjual: "43", returbeli: "22", selisihstok: "6", "mp:SHOPEE": "13", uangmuka: "21", adminbank: "7" };
  const peta = (k: string) => P[k] ?? null;
  const modal = () => 100;
  const it = [{ sku: "x", name: "Raket A", qty: 2, kategori: "Raket" }];
  // pesanan: tanpa peta penjualan:SHOPEE → tidak dibukukan (sudah diinput manual)
  assert.equal(a.jurnalPesanan({ platform: "SHOPEE", orderSn: "1", total: 500, at: new Date(), items: it }, peta, modal).draft, null);
  P["penjualan:SHOPEE"] = "4";
  const ps = a.jurnalPesanan({ platform: "SHOPEE", orderSn: "1", total: 500, at: new Date(), items: it }, peta, modal).draft!;
  assert.deepEqual(ps.baris.map((b) => [b.akun, b.debit, b.kredit]), [["13", 500, 0], ["4", 0, 500], ["5", 200, 0], ["14", 0, 200]]);
  // retur kasir: refund tunai + barang kembali
  const rk = a.jurnalReturKasir({ at: new Date(), cabang: "Tirtonic Solo", notaNo: "N1", refund: 300, method: "Tunai", items: it }, peta, modal).draft!;
  assert.deepEqual(rk.baris.map((b) => [b.akun, b.debit, b.kredit]), [["43", 300, 0], ["11", 0, 300], ["5", 0, 200], ["14", 200, 0]]);
  // opname kurang 1 → beban selisih
  const op = a.jurnalStok({ jenis: "OPNAME", at: new Date(), ket: "o", cabang: "Solo", items: [{ ...it[0], qty: -1, nilai: -100 }] }, peta).draft!;
  assert.deepEqual(op.baris.map((b) => [b.akun, b.debit, b.kredit]), [["14", 0, 100], ["6", 100, 0]]);
  // transfer tanpa persediaan per gudang → tidak ada jurnal; dengan per gudang → pindah akun
  assert.equal(a.jurnalStok({ jenis: "TRANSFER", at: new Date(), ket: "t", cabang: "Jogja", ke: "Solo", items: [{ ...it[0], nilai: 200 }] }, peta).draft, null);
  P["persediaan:Raket:Solo"] = "15";
  const tr = a.jurnalStok({ jenis: "TRANSFER", at: new Date(), ket: "t", cabang: "Jogja", ke: "Solo", items: [{ ...it[0], nilai: 200 }] }, peta).draft!;
  assert.deepEqual(tr.baris.map((b) => [b.akun, b.debit, b.kredit]), [["14", 0, 200], ["15", 200, 0]]);
  // transfer bank + biaya admin
  const kb = a.jurnalKas({ jenis: "TRANSFER", tanggal: new Date(), kas: "11", ke: "12", jumlah: 1000, biaya: 6500 / 1000 }, peta).draft!;
  assert.equal(a.selisih(kb.baris), 0);
  // jasa pasang senar → pendapatan jasa, tanpa HPP
  const js = a.jurnalJual({ notaNo: "J", soldAt: new Date(), branchName: "Solo", channel: "offline", subtotal: 150, grandTotal: 150, payments: [{ method: "Tunai", amount: 150 }], items: [{ sku: null, name: "Jasa pasang senar", qty: 1, kategori: "Jasa", total: 50 }, { sku: "x", name: "Senar", qty: 1, kategori: "Senar", total: 100 }] }, peta, modal).draft!;
  assert.deepEqual(js.baris.map((b) => [b.akun, b.debit, b.kredit]), [["11", 150, 0], ["42", 0, 50], ["4", 0, 100], ["5", 100, 0], ["14", 0, 100]]);
});

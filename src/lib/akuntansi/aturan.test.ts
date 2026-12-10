import { test } from "node:test";
import assert from "node:assert/strict";
import { jurnalJual, jurnalKeluar, jurnalTerima, rapikan, selisih, neraca, labaRugi, akumulasi, susutBulan, kota, type Peta } from "./aturan";
import { bacaNeraca, bacaFaktur, bacaPersediaan, kenali } from "./baca-accurate";

const PETA: Record<string, string> = { "bayar:Tunai:Jogja": "110110", "bayar:QRIS": "110122", penjualan: "400001", diskon: "400004", piutang: "110310", hpp: "5101", "persediaan:Raket": "110410", persediaan: "110401", belumtagih: "210203", "beban:Bensin": "600003" };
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

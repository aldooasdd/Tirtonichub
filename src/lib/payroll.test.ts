import { test } from "node:test";
import assert from "node:assert";
import { ATURAN_AWAL, bonusVideo, hitungGaji, hitungThr, masaKerjaBulan, potongTelat, rentangPeriode, tarifTer, upahJam, upahLembur } from "./payroll";

const P = { gajiPokok: 2_600_000, tunjangan: [{ nama: "Uang makan", nominal: 20_000, perHari: true }, { nama: "Tunjangan jabatan", nominal: 400_000 }], ptkp: "TK/0", bpjsKes: true, bpjsTk: true };
const I = { hadir: 24, alpa: 1, telatMenit: 30, lemburJam: 2, manual: [{ nama: "Bonus target", nominal: 250_000 }, { nama: "Barang rusak", nominal: -50_000 }], kasbon: [{ id: "k", nominal: 100_000 }] };

test("tarifTer", () => {
  assert.strictEqual(tarifTer("TK/0", 5_400_000), 0);
  assert.strictEqual(tarifTer("TK/0", 5_400_001), 0.25);
  assert.strictEqual(tarifTer("K/1", 9_000_000), 1);
  assert.strictEqual(tarifTer("K/3", 2_000_000_000), 34);
});

test("hitungGaji", () => {
  const h = hitungGaji(P, { ...ATURAN_AWAL, potongTelatPerMenit: 1000, lemburPerJam: 15_000 }, I);
  // pendapatan: 2.600.000 + 480.000 + 400.000 + 30.000 + 250.000
  assert.strictEqual(h.bruto, 3_760_000);
  const pot = Object.fromEntries(h.potongan.map((b) => [b.nama, b.nominal]));
  assert.strictEqual(pot["Alpa 1 hari"], 100_000);
  assert.strictEqual(pot["Telat 30 menit"], 30_000);
  assert.strictEqual(pot["Barang rusak"], 50_000);
  assert.strictEqual(pot["Cicilan kasbon"], 100_000);
  assert.strictEqual(pot["BPJS Kesehatan 1%"], 30_000); // dasar 3.000.000
  assert.strictEqual(pot["BPJS JHT 2%"], 60_000);
  assert.strictEqual(pot["BPJS JP 1%"], 30_000);
  assert.ok(!h.potongan.some((b) => b.nama.startsWith("PPh"))); // di bawah 5,4 jt → TER 0%
  assert.strictEqual(h.neto, h.bruto - h.totalPotongan);
});

test("PPh 21 dipotong / ditanggung", () => {
  const p = { ...P, gajiPokok: 9_000_000, tunjangan: [] };
  const a = hitungGaji(p, ATURAN_AWAL, { ...I, manual: [], kasbon: [], alpa: 0, lemburJam: 0 });
  const pph = a.potongan.find((b) => b.nama.startsWith("PPh"));
  assert.ok(pph && pph.nominal > 0);
  const b = hitungGaji(p, { ...ATURAN_AWAL, pph21: "tanggung" }, { ...I, manual: [], kasbon: [], alpa: 0, lemburJam: 0 });
  assert.ok(!b.potongan.some((x) => x.nama.startsWith("PPh")) && b.perusahaan.some((x) => x.nama.startsWith("PPh")));
});

test("THR & periode", () => {
  assert.strictEqual(hitungThr(P, { ...ATURAN_AWAL, pph21: "tidak" }, 6).bruto, 1_500_000);
  assert.strictEqual(hitungThr(P, ATURAN_AWAL, null).bruto, 3_000_000);
  assert.strictEqual(hitungThr(P, ATURAN_AWAL, 0).bruto, 0);
  assert.strictEqual(masaKerjaBulan(new Date("2026-01-15"), new Date("2026-07-14")), 5);
  assert.deepStrictEqual(rentangPeriode("2026-12", 1).map((d) => d.toISOString().slice(0, 10)), ["2026-12-01", "2026-12-31"]);
  assert.deepStrictEqual(rentangPeriode("2026-01", 26).map((d) => d.toISOString().slice(0, 10)), ["2025-12-26", "2026-01-25"]);
});

test("telat per cabang: jam dibulatkan, sisa ≥30 menit tarif 30, lebihnya per menit", () => {
  const c = { telat30: 8000, telat60: 15000, upahTetap: 2_624_387, upahKontrak: 2_002_000 };
  assert.equal(potongTelat(0, c, 193), 0);
  assert.equal(potongTelat(10, c, 193), 1930);
  assert.equal(potongTelat(30, c, 193), 8000);
  assert.equal(potongTelat(45, c, 193), 10895);
  assert.equal(potongTelat(60, c, 193), 15000);
  assert.equal(potongTelat(80, c, 193), 18860);
  assert.equal(potongTelat(120, c, 193), 30000);
  assert.equal(Math.round(upahJam(c, true) / 60), 253); // sama tabel brief
});

test("lembur: jam ke-1 ×1,5, berikutnya ×2; slip pakai aturan cabang", () => {
  assert.equal(upahLembur(1, 100), 150);
  assert.equal(upahLembur(3, 100), 550);
  const c = { telat30: 8000, telat60: 15000, upahTetap: 1_730_000, upahKontrak: 1_730_000 }; // 10.000/jam
  const h = hitungGaji({ gajiPokok: 1_730_000, tunjangan: [], ptkp: "TK/0", bpjsKes: false, bpjsTk: false }, { ...ATURAN_AWAL, pph21: "tidak", cabang: { b1: c } },
    { hadir: 20, alpa: 0, telatMenit: 45, lemburJam: 0, telatHarian: [45], lemburHari: [2], cabangId: "b1", tetap: true, manual: [], kasbon: [] });
  assert.equal(h.pendapatan.find((p) => p.nama.startsWith("Lembur"))?.nominal, 35000);
  assert.equal(h.potongan.find((p) => p.nama.startsWith("Telat"))?.nominal, 10500); // 8.000 + 15 × 166,67
});

test("bonus video per nilai KPI", () => {
  assert.deepEqual([50, 70, 79, 80, 89, 90, 100].map(bonusVideo), [5000, 10000, 10000, 20000, 20000, 30000, 30000]);
});

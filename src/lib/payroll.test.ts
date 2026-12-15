import { test } from "node:test";
import assert from "node:assert";
import { ATURAN_AWAL, hitungGaji, hitungThr, masaKerjaBulan, rentangPeriode, tarifTer } from "./payroll";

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

import { test } from "node:test";
import assert from "node:assert/strict";
import { rekap, selisihCounter } from "./mesin-senar";

test("selisih counter + counter berputar", () => {
  assert.equal(selisihCounter(9302, 9692, 8), 390);
  assert.equal(selisihCounter(999_990, 30, 6), 40);
});

test("rekap contoh owner: 390 tarikan, 10 raket, standar 380 → OK", () => {
  const r = rekap(390, { raket: 10, tarikanStandar: 380, tanpaData: 0 });
  assert.equal(r.selisih, 10);
  assert.equal(r.estimasiRaket, 10.3);
  assert.equal(r.status, "OK");
  assert.ok(Math.abs(r.persen! - 0.0256) < 0.001);
});

test("perlu cek: >30%, minus, atau mesin jalan tanpa transaksi", () => {
  assert.equal(rekap(600, { raket: 10, tarikanStandar: 380, tanpaData: 0 }).status, "PERLU_CEK");
  assert.equal(rekap(300, { raket: 10, tarikanStandar: 380, tanpaData: 0 }).status, "PERLU_CEK");
  assert.equal(rekap(80, { raket: 0, tarikanStandar: 0, tanpaData: 0 }).status, "PERLU_CEK");
  assert.equal(rekap(0, { raket: 0, tarikanStandar: 0, tanpaData: 0 }).status, "OK");
  assert.equal(rekap(null, { raket: 3, tarikanStandar: 111, tanpaData: 0 }).status, "BELUM");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { gabungSku, isEpc, nomorDok, statusTerima } from "./wms";

test("isEpc: 24 hex saja", () => {
  assert.equal(isEpc("E28069152000501CFC977DE0"), true);
  assert.equal(isEpc("8991234567890"), false);
  assert.equal(isEpc("E28069152000501CFC977DE"), false);
});

test("nomorDok: tanggal WIB", () => {
  assert.equal(nomorDok("TRF", new Date("2026-11-30T18:00:00Z"), 7), "TRF-261201-007");
});

test("statusTerima", () => {
  assert.equal(statusTerima([{ qtyKirim: 2, qtyTerima: 2 }]), "DITERIMA");
  assert.equal(statusTerima([{ qtyKirim: 2, qtyTerima: 1 }]), "SELISIH");
});

test("gabungSku", () => {
  assert.deepEqual(gabungSku([{ sku: "A1", qty: 1 }, { sku: "a1", qty: 2 }, { sku: "B", qty: 1 }]), [{ sku: "A1", qty: 3 }, { sku: "B", qty: 1 }]);
});

test("cekPacking", async () => {
  const { cekPacking } = await import("./wms");
  const h = [{ sku: "A", qty: 2 }, { sku: "B", qty: 1 }];
  assert.equal(cekPacking(h, { a: 2, b: 1 }).beres, true);
  assert.equal(cekPacking(h, { a: 1, b: 1 }).kurang.length, 1);
  assert.equal(cekPacking(h, { a: 3, b: 1 }).lebih.length, 1);
});

test("deltaDok", async () => {
  const { deltaDok } = await import("./wms");
  assert.equal(deltaDok("TERIMA", 10, 2), 8);
  assert.equal(deltaDok("RETUR_JUAL", 1, 1), 0);
  assert.equal(deltaDok("RETUR_BELI", 3, 0), -3);
});

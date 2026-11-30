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

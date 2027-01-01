import { test } from "node:test";
import assert from "node:assert/strict";
import { pickSource, stokKurang, type BranchStock } from "./pos-source";

const s = (id: string, stock: number, mine = false): BranchStock => ({ branchId: id, label: id, stock, mine });

test("stok selalu dari cabang sendiri", () => {
  assert.deepEqual(pickSource([s("jog", 0, true), s("solo", 9)]), { from: "jog", tie: null });
  assert.deepEqual(pickSource([{ branchId: null, label: "Gudang X", stock: 9, mine: false }]), { from: null, tie: null });
});

test("stok cabang sendiri kurang → diblokir, kecuali RFID / jasa", () => {
  const l = (qty: number, epcs: string[] = [], sku = "A1") => ({ sku, qty, epcs, stocks: [s("jog", 1, true), s("solo", 9)] });
  assert.equal(stokKurang(l(1)), null);
  assert.equal(stokKurang(l(2)), 1);
  assert.equal(stokKurang(l(2, ["E1", "E2"])), null);
  assert.equal(stokKurang(l(5, [], "JASA-SENAR")), null);
  assert.equal(stokKurang({ sku: "B", qty: 3, epcs: [], stocks: [s("solo", 0)] }), null);
});

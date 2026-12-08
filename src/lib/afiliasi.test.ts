import { test } from "node:test";
import assert from "node:assert/strict";
import { hargaAfiliator, hitungUntung } from "./afiliasi";

test("harga affiliator", () => {
  assert.equal(hargaAfiliator(1_000_000, 10), 900_000);
  assert.equal(hargaAfiliator(99_999, 15), 84_999);
  assert.equal(hargaAfiliator(500_000, 0), 500_000);
  assert.equal(hargaAfiliator(500_000, 150), 0); // dibatasi 100%
});

test("untung & validasi harga jual", () => {
  assert.deepEqual(hitungUntung([{ qty: 2, hargaJual: 950_000, hargaAfiliator: 900_000 }, { qty: 1, hargaJual: 100_000, hargaAfiliator: 100_000 }]), { ok: true, subtotal: 2_000_000, untung: 100_000 });
  assert.equal(hitungUntung([{ qty: 1, hargaJual: 899_999, hargaAfiliator: 900_000 }]).ok, false);
  assert.equal(hitungUntung([{ qty: 0, hargaJual: 1, hargaAfiliator: 1 }]).ok, false);
});

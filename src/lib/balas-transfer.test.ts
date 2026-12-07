import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBalasTransfer } from "./balas-transfer";

test("hanya balasan masuk", () => {
  assert.deepEqual(parseBalasTransfer("Masuk"), { kode: null });
  assert.deepEqual(parseBalasTransfer("masuk ab12cd34"), { kode: "AB12CD34" });
  assert.equal(parseBalasTransfer("sudah masuk"), null);
  assert.equal(parseBalasTransfer("ok"), null);
  assert.equal(parseBalasTransfer("belum masuk"), null);
  assert.equal(parseBalasTransfer("masuk tapi kurang"), null);
});

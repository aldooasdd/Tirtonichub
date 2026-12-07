import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBalasTransfer } from "./balas-transfer";

test("balasan masuk", () => {
  assert.deepEqual(parseBalasTransfer("Masuk"), { kode: null });
  assert.deepEqual(parseBalasTransfer("sudah masuk"), { kode: null });
  assert.deepEqual(parseBalasTransfer("masuk ab12cd34"), { kode: "AB12CD34" });
  assert.deepEqual(parseBalasTransfer("ok"), { kode: null });
  assert.equal(parseBalasTransfer("belum masuk"), null);
  assert.equal(parseBalasTransfer("tolak"), null);
});

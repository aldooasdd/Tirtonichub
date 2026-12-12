import { test } from "node:test";
import assert from "node:assert/strict";
import { cekEdc, type Edc } from "./edc";

const e = (x: Partial<Edc>): Edc => ({ bank: "BCA", alias: "", koneksi: "LAN", ip: "192.168.100.20", manual: true, metode: [], ...x });

test("cekEdc", () => {
  const ok = cekEdc([e({ metode: ["Debit BCA", "Kredit BRI", "QRIS"] })]);
  assert.ok("list" in ok);
  assert.deepEqual(ok.list[0].metode, ["Debit BCA", "QRIS"]);
  assert.equal(ok.list[0].alias, "EDC BCA");
  assert.ok("error" in cekEdc([e({ ip: "192.168.1.300" })]));
  assert.ok("error" in cekEdc([e({ bank: "BNI" })]));
  const bt = cekEdc([e({ koneksi: "Bluetooth", ip: "x" })]);
  assert.ok("list" in bt && bt.list[0].ip === "");
});

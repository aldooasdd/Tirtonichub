import { test } from "node:test";
import assert from "node:assert";
import { malamBerikut } from "./nota-otomatis";

const iso = (d: Date | null) => (d ? d.toISOString() : null);

test("malamBerikut: ≥21.00 WIB → 00.00 besok, selain itu null", () => {
  // 20 Des 21.51 WIB (14:51Z) → 21 Des 00.00 WIB (20 Des 17:00Z)
  assert.strictEqual(iso(malamBerikut(new Date("2026-12-20T14:51:00Z"))), "2026-12-20T17:00:00.000Z");
  // tepat 21.00 WIB (14:00Z) → besok
  assert.strictEqual(iso(malamBerikut(new Date("2026-12-20T14:00:00Z"))), "2026-12-20T17:00:00.000Z");
  // 20.59 WIB (13:59Z) → null
  assert.strictEqual(malamBerikut(new Date("2026-12-20T13:59:00Z")), null);
  // 23.30 WIB akhir bulan (31 Des 16:30Z) → 1 Jan 00.00 WIB (31 Des 17:00Z)
  assert.strictEqual(iso(malamBerikut(new Date("2026-12-31T16:30:00Z"))), "2026-12-31T17:00:00.000Z");
});

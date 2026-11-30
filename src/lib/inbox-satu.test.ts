import { test } from "node:test";
import assert from "node:assert/strict";
import { hpSama, sisa24, sla, umur } from "./inbox-satu";

test("umur & sla", () => {
  assert.equal(umur(5 * 60000), "5 mnt");
  assert.equal(umur(3 * 3600_000), "3 jam");
  assert.equal(umur(50 * 3600_000), "2 hr");
  assert.deepEqual(sla(false, 999999), { tone: "ok", label: "Dibalas" });
  assert.deepEqual(sla(true, 4 * 60000), { tone: "warn", label: "4 mnt" });
  assert.deepEqual(sla(true, 12 * 60000), { tone: "bad", label: "Belum dibalas 12 mnt" });
});

test("hpSama", () => {
  assert.ok(hpSama("6281234567890", "081234567890"));
  assert.ok(hpSama("+62 812-3456-7890", "6281234567890"));
  assert.ok(!hpSama("62812****890", "6281234567890"));
  assert.ok(!hpSama("1234", "1234"));
  assert.ok(!hpSama(null, "6281234567890"));
});

test("sisa24", () => {
  assert.equal(sisa24(0, 1000), null);
  assert.equal(sisa24(1000, 1000 + 23 * 3600_000), "1 jam");
  assert.equal(sisa24(1000, 1000 + 25 * 3600_000), null);
});

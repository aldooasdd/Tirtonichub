import { test } from "node:test";
import assert from "node:assert/strict";
import { tandaiCek, jumlahCek } from "./packing";

test("centang, batal, hitung", () => {
  const t = new Date("2026-12-24T02:00:00Z");
  let c = tandaiCek(null, "packing/a.jpg", true, "Rina", t);
  c = tandaiCek(c, "packing/b.jpg", true, "Rina", t);
  assert.equal(c["packing/a.jpg"].by, "Rina");
  assert.equal(jumlahCek(c, ["packing/a.jpg", "packing/b.jpg", "packing/c.jpg"]), 2);
  c = tandaiCek(c, "packing/a.jpg", false, "Rina", t);
  assert.equal(jumlahCek(c, ["packing/a.jpg", "packing/b.jpg"]), 1);
});

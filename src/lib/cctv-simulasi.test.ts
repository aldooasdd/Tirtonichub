import { test } from "node:test";
import assert from "node:assert/strict";
import { simulasi } from "./cctv-simulasi";

test("simulasi deterministik & masuk akal", () => {
  const a = simulasi("Jogja", "2026-12-24");
  assert.deepEqual(a, simulasi("Jogja", "2026-12-24"));
  assert.notDeepEqual(a, simulasi("Solo", "2026-12-24"));
  assert.equal(a.perJam.length, 12);
  assert.ok(a.perJam.every((p) => p.staf >= 1 && p.pengunjung > 0));
  assert.ok(a.kasirDijaga > 0 && a.kasirDijaga <= 100);
});

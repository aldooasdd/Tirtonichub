import { test } from "node:test";
import assert from "node:assert/strict";
import { kurirInstan } from "./auto-label";

test("kurir instan/same day ditahan, reguler tetap otomatis", () => {
  for (const k of ["GrabExpress Instant", "GoSend Same Day", "Instant", "Same Day", "Sameday"]) assert.equal(kurirInstan(k), true, k);
  for (const k of ["SPX Standard", "J&T Express", "JNE Reguler", null, ""]) assert.equal(kurirInstan(k), false, String(k));
});

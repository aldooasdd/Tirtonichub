import { test } from "node:test";
import assert from "node:assert/strict";
import { kurirInstan } from "./auto-label";

test("kurir instan/same day ditahan, reguler tetap otomatis", () => {
  for (const k of ["GrabExpress Instant", "GoSend Same Day", "Instant", "Same Day", "Sameday", "Same-day", "SPX Instant Prioritas", "Gosend Instant", "Grab", "Gojek"]) assert.equal(kurirInstan(k), true, k);
  for (const k of ["SPX Standard", "J&T Express", "JNE Reguler", "JNE YES", "IDX", "Anteraja", "J&T Cargo", "Standard shipping", "Economical", null, ""]) assert.equal(kurirInstan(k), false, String(k));
});

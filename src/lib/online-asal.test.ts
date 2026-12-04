import { test } from "node:test";
import assert from "node:assert/strict";
import { asalOnline } from "./online-asal";

test("tebak marketplace asal", () => {
  assert.equal(asalOnline("TIRT-261104-1234"), "WEBSITE");
  assert.equal(asalOnline("241104ABCD1234"), "SHOPEE");
  assert.equal(asalOnline("579123456789012345"), "TOKOPEDIA");
  assert.equal(asalOnline("INV/20261104/MPL/123"), "TOKOPEDIA");
  assert.equal(asalOnline(null, "Shopee Pay"), "SHOPEE");
  assert.equal(asalOnline("X-1"), null);
});

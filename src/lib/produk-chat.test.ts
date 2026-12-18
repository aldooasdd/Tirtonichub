import { test } from "node:test";
import assert from "node:assert/strict";
import { cocok, indeks } from "./produk-chat";

const ix = indeks([
  { key: "gp", label: "Sepatu Tenis Nike GP Challenge 1.5 Lemon Tennis BNIB ORIGINAL" },
  { key: "gp-pro", label: "Sepatu Tenis Nike GP Challenge Pro Hard Court" },
  { key: "rpm", label: "Babolat RPM Rough Senar Tenis" },
  { key: "enf", label: "Sepatu Tenis Mizuno Wave Enforce Court AC Iron Gate" },
]);

test("cocok produk dari chat", () => {
  assert.equal(cocok(ix, "kak gp challenge 1.5 size 42 ready?"), "gp");
  assert.equal(cocok(ix, "senar rpm rough ada?"), "rpm");
  assert.equal(cocok(ix, "mizuno enforce court iron gate 41"), "enf");
  assert.equal(cocok(ix, "halo kak mau tanya"), null);
  assert.equal(cocok(ix, "nike aja"), null);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { nextShareTok, TOK_RE } from "./share-link";

test("link menyala: server membuat kode, kiriman klien diabaikan", () => {
  const a = nextShareTok(undefined, { all: true, link: true, tok: "palsu" });
  assert.ok(a?.tok && TOK_RE.test(a.tok) && a.tok !== "palsu");
});
test("kode lama dipertahankan selama link tetap menyala", () => {
  const a = nextShareTok(undefined, { link: true });
  assert.equal(nextShareTok(a, { all: true, link: true, tok: "x" })?.tok, a?.tok);
});
test("link dimatikan: kode dibuang", () => {
  const a = nextShareTok(undefined, { link: true });
  assert.deepEqual(nextShareTok(a, { all: false, codes: [], tok: a?.tok }), { all: false, codes: [] });
});
test("tanpa share tetap tanpa share", () => {
  assert.equal(nextShareTok({ link: true, tok: "x" }, undefined), undefined);
});

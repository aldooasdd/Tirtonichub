import { test } from "node:test";
import assert from "node:assert/strict";
import { hitungAkses, menuDariPath } from "./akses";

test("matriks bawaan & gabungan peran", () => {
  assert.equal(hitungAkses(["BOSS"]).saldo, "manage");
  assert.equal(hitungAkses(["ORDER_SPECIALIST"]).produk, "manage"); // sementara (18 Des)
  assert.equal(hitungAkses(["ORDER_SPECIALIST"]).pos, "view");
  assert.equal(hitungAkses(["ORDER_SPECIALIST"])["cek-transfer"], "none");
  assert.equal(hitungAkses(["STOCK_ROOM"]).pesanan, "view");
  assert.equal(hitungAkses(["HR"]).pesanan, "none"); // HR tak dapat menu Channel
  assert.equal(hitungAkses(["FINANCE", "MEDIA"]).produk, "manage"); // gabungan
  assert.equal(hitungAkses(["MEDIA"]).inbox, "none");
  assert.equal(hitungAkses(["MEDIA"], { peran: [], user: [{ menuKey: "inbox", level: "manage" }] }).inbox, "manage");
  assert.equal(hitungAkses(["FINANCE"], { peran: [{ role: "finance", menuKey: "pos", level: "none" }], user: [] }).pos, "none");
  assert.equal(hitungAkses(["FINANCE"], { peran: [{ role: "finance", menuKey: "peran", level: "manage" }], user: [] }).peran, "none");
  assert.equal(hitungAkses(["ORDER_SPECIALIST"]).lain, "none");
});

test("menu dari path", () => {
  assert.equal(menuDariPath("/channel"), "pesanan");
  assert.equal(menuDariPath("/channel/produk/tag/data"), "data-tag");
  assert.equal(menuDariPath("/channel/produk/A/1/edit"), "produk");
  assert.equal(menuDariPath("/channel/baru-nanti"), "lain"); // halaman Channel baru → hanya Owner
  assert.equal(menuDariPath("/beranda"), null);
});

test("Cek Transfer: Finance & Owner kelola, OS/Studio/Stockroom tidak", () => {
  assert.equal(menuDariPath("/channel/cek-transfer"), "cek-transfer");
  assert.equal(hitungAkses(["FINANCE"])["cek-transfer"], "manage");
  assert.equal(hitungAkses(["BOSS"])["cek-transfer"], "manage");
  for (const r of ["ORDER_SPECIALIST", "MEDIA", "STOCK_ROOM"]) assert.equal(hitungAkses([r])["cek-transfer"], "none", r);
});

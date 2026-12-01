import { test } from "node:test";
import assert from "node:assert/strict";
import { cocokkan, rekap, persen } from "./inquiry";

const d = (day: number) => new Date(Date.UTC(2026, 11, day));

test("cocokkan: belanja ≤7 hari closing, lewat 7 hari tidak, IG menunggu", () => {
  const kirim = [
    { id: "a", at: d(1), kanal: "WA", phone: "62811", nama: null },
    { id: "b", at: d(1), kanal: "WA", phone: "62822", nama: null },
    { id: "c", at: d(1), kanal: "IG", phone: null, nama: "budi" },
    { id: "e", at: d(1), kanal: "SHOPEE", phone: null, nama: "Budi_X" },
    { id: "f", at: d(9), kanal: "WA", phone: "62833", nama: null },
  ];
  const beli = [
    { key: "62811", at: d(5), ref: "n1", omzet: 100, sumber: "nota" as const },
    { key: "62822", at: d(10), ref: "n2", omzet: 50, sumber: "nota" as const }, // lewat 7 hari
    { key: "SHOPEE:budi_x", at: d(2), ref: "o1", omzet: 70, sumber: "marketplace" as const },
  ];
  const r = Object.fromEntries(cocokkan(kirim, beli, d(12)).map((x) => [x.id, x]));
  assert.equal(r.a.closing, true);
  assert.equal(r.a.omzet, 100);
  assert.equal(r.b.closing, false);
  assert.equal(r.c, undefined);
  assert.equal(r.e.ref, "o1");
  assert.equal(r.f, undefined); // baru 3 hari, masih menunggu
});

test("rekap & persen abaikan yang menunggu", () => {
  const rows = [
    { userId: "u", kanal: "WA", sku: "x", produk: "X", closing: true, omzet: 10 },
    { userId: "u", kanal: "WA", sku: "x", produk: "X", closing: false, omzet: null },
    { userId: "u", kanal: "WA", sku: "x", produk: "X", closing: null, omzet: null },
  ];
  const [x] = rekap(rows, (r) => [r.sku, r.produk]);
  assert.deepEqual([x.kirim, x.closing, x.tidak, x.omzet], [3, 1, 1, 10]);
  assert.equal(persen(x), 50);
});

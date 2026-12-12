import { test } from "node:test";
import assert from "node:assert/strict";
import { hitung, keputusanWa, kategori, potonganPromo } from "./pos-rules";

test("promo: beli 3 bola, 1 diskon 50%", () => {
  const promos = [{ sku: "BALL", nama: "Bola 3 diskon 50% 1", beli: 3, pct: 50 }];
  assert.equal(potonganPromo([{ sku: "ball", price: 120000, qty: 2 }], promos).total, 0);
  assert.equal(potonganPromo([{ sku: "ball", price: 120000, qty: 3 }], promos).total, 60000);
  assert.equal(potonganPromo([{ sku: "ball", price: 120000, qty: 7 }], promos).total, 120000);
});

test("diskon % dihitung setelah promo", () => {
  const r = hitung([{ sku: "A", price: 100000, qty: 2 }, { sku: "BALL", price: 120000, qty: 3 }], [{ sku: "BALL", nama: "x", beli: 3, pct: 50 }], 10);
  assert.equal(r.sub, 560000);
  assert.equal(r.promo, 60000);
  assert.equal(r.diskon, 50000);
  assert.equal(r.total, 450000);
});

test("balasan WA", () => {
  assert.equal(keputusanWa(" Setuju "), "SETUJU");
  assert.equal(keputusanWa("ok"), null);
  assert.equal(keputusanWa("tolak aja"), "TOLAK");
  assert.equal(keputusanWa("setujuuu"), null);
  assert.equal(keputusanWa("siapa ini"), null);
});

test("kategori", () => {
  assert.equal(kategori("Babolat RPM Blast 1.25"), "Senar");
  assert.equal(kategori("Wilson Blade 98 v9 G2"), "Raket");
  assert.equal(kategori("Asics Gel-Resolution 11"), "Sepatu");
  assert.equal(kategori("Jasa pasang senar"), "Jasa");
  assert.equal(kategori("Kaus kaki tenis Asics"), "Aksesoris");
});

test("kategori: seri Mizuno 'Racket Sport' tetap Apparel", () => {
  assert.equal(kategori("Baju Tenis Mizuno Insignia Blue Racket Sport Graphic SS Tee Men Tennis"), "Apparel");
  assert.equal(kategori("Rok Tenis Mizuno Putih Racket Sport Skirt Tennis Womens"), "Apparel");
  assert.equal(kategori("Raket Tenis Yonex Ezone 98"), "Raket");
  assert.equal(kategori("Kaos Kaki Babolat"), "Aksesoris");
});

test("bagiSplit: tunai lebih jadi kembalian, non-tunai tak boleh lebih", async () => {
  const { bagiSplit } = await import("./pos-rules");
  const M = ["Debit BCA", "Transfer BRI", "QRIS"];
  assert.deepEqual(bagiSplit([{ method: "Debit BCA", amount: 60_000 }, { method: "Tunai", amount: 50_000 }], 100_000, M), { payments: [{ method: "Tunai", amount: 40_000 }, { method: "Debit BCA", amount: 60_000 }], change: 10_000 });
  assert.deepEqual(bagiSplit([{ method: "Debit BCA", amount: 30_000 }, { method: "QRIS", amount: 70_000, qrisId: "q1" }], 100_000, M), { payments: [{ method: "Debit BCA", amount: 30_000 }, { method: "QRIS", amount: 70_000, ref: "q1" }], change: 0 });
  assert.ok("error" in bagiSplit([{ method: "Debit BCA", amount: 120_000 }], 100_000, M));
  assert.ok("error" in bagiSplit([{ method: "Debit BCA", amount: 50_000 }], 100_000, M));
  assert.ok("error" in bagiSplit([{ method: "Transfer", amount: 100_000 }], 100_000, M));
});

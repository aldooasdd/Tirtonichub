import { test } from "node:test";
import assert from "node:assert/strict";
import { hitung, keputusanWa, kategori, nilaiBaris, poinMaks, potonganPromo, qtySah, stokSetengah } from "./pos-rules";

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
  assert.equal(kategori("Grip Tenis MSV Overgrip Cyber Wet Tacky Feel Tennis Original"), "Aksesoris");
  assert.equal(kategori("Grip Dasar Tenis Toalson Asterista Replacement Japan Grip Original"), "Aksesoris");
  assert.equal(kategori("Tas Duffle Tenis Toroline Tennis BNWT ORIGINAL"), "Aksesoris");
  assert.equal(kategori("Peredam Tenis Luxilon Legacy Extreme Feel Dampener Tennis ORIGINAL"), "Aksesoris");
  for (const n of ["Solinco Tour Bite (1.30mm)", "Deshibeli 3N (Pink / 1.20mm)", "ISOSPEED Black Fire (Hitam / 1.20mm)", "Signum Pro Thunderstorm", "Toroline O-Toro (Hitam)", "Grapplesnake Paradox Pro (Green)", "Luxilon 4G Black", "MSV Swift Comfort", "Yonex Rexis Speed Power (Kuning)", "Wilson Revolve Spin", "Dunlop Explosive", "Toalson Ultimate 115 Hybrid Control"]) assert.equal(kategori(n), "Senar", n);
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

test("senar 0,5: validasi qty & nilai baris", () => {
  const senar = "Senar Tenis Yonex Polytour Spin Potongan Reel 12m";
  assert.equal(qtySah(senar, 0.5), true);
  assert.equal(qtySah(senar, 1.5), true);
  assert.equal(qtySah(senar, 0.3), false);
  assert.equal(qtySah("Babolat Pure Aero 2023", 0.5), false);
  assert.equal(qtySah("Babolat Pure Aero 2023", 2), true);
  assert.equal(nilaiBaris(85001, 0.5), 42501);
  assert.equal(hitung([{ sku: "S", price: 85000, qty: 0.5 }], [], 0).total, 42500);
});

test("senar 0,5: stok ½ terbuka", () => {
  // jual ½ tanpa sisa → potong 1, sisa ½; jual ½ lagi → pakai sisa
  assert.deepEqual(stokSetengah(0.5, false, "jual"), { stok: 1, terbuka: true });
  assert.deepEqual(stokSetengah(0.5, true, "jual"), { stok: 0, terbuka: false });
  assert.deepEqual(stokSetengah(1.5, false, "jual"), { stok: 2, terbuka: true });
  assert.deepEqual(stokSetengah(1.5, true, "jual"), { stok: 1, terbuka: false });
  assert.deepEqual(stokSetengah(2, true, "jual"), { stok: 2, terbuka: true });
  // retur ½: ada sisa → jadi utuh (+1); tanpa sisa → jadi sisa ½
  assert.deepEqual(stokSetengah(0.5, true, "retur"), { stok: 1, terbuka: false });
  assert.deepEqual(stokSetengah(0.5, false, "retur"), { stok: 0, terbuka: true });
});

test("poinMaks: semua saldo, maks sebesar total, min 50", () => {
  assert.strictEqual(poinMaks(120, 500_000), 120);
  assert.strictEqual(poinMaks(800, 350_500), 350); // sisa 450 tetap tersimpan
  assert.strictEqual(poinMaks(49, 500_000), 0);
  assert.strictEqual(poinMaks(60, 0), 0);
});

test("beli raket → jasa pasang senar gratis 1 per raket", () => {
  const raket = { sku: "R1", name: "Raket Babolat Pure Aero", price: 3000000, qty: 1 };
  const jasa = { sku: "JASA-STRING-2K", name: "Jasa Stringing 2 Knots", price: 35000, qty: 2 };
  assert.equal(potonganPromo([raket, jasa], []).total, 35000);
  assert.equal(potonganPromo([jasa], []).total, 0);
  assert.equal(potonganPromo([{ ...raket, qty: 2 }, jasa], []).total, 70000);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { produkStatus, susunPaket, type Kandidat, type Jenis } from "./status-wa";

const k = (jenis: Jenis, key: string, o: Partial<Kandidat> = {}): Kandidat => ({ jenis, key, produk: true, kategori: null, teks: key, harga: 300_000, ...o });

test("isi 10 konten, slot berurutan, tanpa ulang produk", () => {
  const pools = {
    PROMO: [k("PROMO", "p1")],
    STOK_TIPIS: [k("STOK_TIPIS", "t1"), k("STOK_TIPIS", "t2")],
    TERLARIS: [k("TERLARIS", "a"), k("TERLARIS", "b"), k("TERLARIS", "c"), k("TERLARIS", "d")],
    BARU: [k("BARU", "a"), k("BARU", "n1"), k("BARU", "n2")],
    MURAH: [k("MURAH", "m1"), k("MURAH", "m2")],
    TIPS: [k("TIPS", "m:tip1", { produk: false })],
    STOK_BANYAK: [k("STOK_BANYAK", "s1"), k("STOK_BANYAK", "s2"), k("STOK_BANYAK", "s3")],
  };
  const r = susunPaket(pools, 2, new Set(["b"]));
  assert.equal(r.length, 10);
  assert.deepEqual(r.slice(0, 2).map((x) => x.key), ["p1", "t1"]); // pemicu: 1 promo + 1 stok tipis
  assert.equal(new Set(r.map((x) => x.key)).size, 10);
  assert.ok(!r.some((x) => x.key === "b")); // tampil 7 hari terakhir
});

test("unggulan: ambil 1 produk mahal dulu, sepatu sisa ukuran sedikit dilewati", () => {
  const pools = {
    TERLARIS: [k("TERLARIS", "sp", { sepatuSedikit: true, harga: 2_000_000 }), k("TERLARIS", "x"), k("TERLARIS", "mahal", { harga: 1_800_000 })],
  };
  const r = susunPaket(pools, 2, new Set(), 3);
  assert.equal(r[0].key, "mahal");
  assert.ok(!r.slice(0, 2).some((x) => x.key === "sp"));
});

test("maks 3 produk per kategori", () => {
  const pools = { TERLARIS: Array.from({ length: 6 }, (_, i) => k("TERLARIS", `s${i}`, { kategori: "Sepatu" })) };
  assert.equal(susunPaket(pools, 2, new Set()).length, 3);
});

test("slot tema mengikuti hari (Selasa = raket)", () => {
  const pools = { STOK_BANYAK: [k("STOK_BANYAK", "tas", { kategori: "Tas" }), k("STOK_BANYAK", "rk", { kategori: "Raket Tenis" })] };
  const r = susunPaket(pools, 2, new Set(), 1);
  assert.equal(r[0].key, "rk");
});

test("hanya sepatu, raket, apparel & tas", () => {
  assert.ok(produkStatus("Sepatu Tenis Asics Gel Resolution 9"));
  assert.ok(produkStatus("Raket Tenis Babolat Pure Aero 2023"));
  assert.ok(produkStatus("Baju Tenis Mizuno Racket Sport Tee"));
  assert.ok(produkStatus("Tas Raket Tenis Wilson Super Tour"));
  assert.ok(!produkStatus("Grip Tenis Yonex Super Grap untuk Raket"));
  assert.ok(!produkStatus("Senar Tenis Luxilon ALU Power"));
  assert.ok(!produkStatus("Kaos Kaki Tenis Nike"));
  assert.ok(!produkStatus("Bola Tenis Slazenger"));
  assert.ok(produkStatus("Wilson Clash 100 V2", "Raket Tenis"));
});

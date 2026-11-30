import { test } from "node:test";
import assert from "node:assert/strict";
import { MARGIN_AWAL, alokasi, saranIklan, sinyal } from "./iklan";

test("sinyal: ambang ROAS × margin", () => {
  assert.equal(sinyal(500, 100, 0.3), "up"); // 1.5
  assert.equal(sinyal(400, 100, 0.3), "hold"); // 1.2
  assert.equal(sinyal(310, 100, 0.3), "watch"); // 0.93
  assert.equal(sinyal(200, 100, 0.3), "loss");
  assert.equal(sinyal(100, 0, 0.3), null);
});

test("saran: rugi, naikkan, istilah negatif; dijeda dilewati", () => {
  const s = saranIklan(
    [
      { kanal: "shopee", nama: "A", biaya: 200_000, omzet: 300_000, order: 1 },
      { kanal: "google", nama: "B", biaya: 100_000, omzet: 800_000, order: 5, status: "ENABLED" },
      { kanal: "google", nama: "C", biaya: 500_000, omzet: 0, order: 0, status: "PAUSED" },
      { kanal: "meta", nama: "D", biaya: 10_000, omzet: 0, order: 0 },
    ],
    [{ teks: "tennis", kampanye: "Search", biaya: 410_000, klik: 96, konversi: 0 }, { teks: "raket", kampanye: "Search", biaya: 410_000, klik: 9, konversi: 2 }],
    MARGIN_AWAL,
  );
  assert.deepEqual(s.map((x) => x.key), ["rugi:shopee:A", "naik:google:B", "neg:google:tennis"]);
  assert.equal(s[1].perluOwner, true);
});

test("alokasi: total tetap, rugi pindah ke terbaik", () => {
  const r = alokasi({ google: 100, meta: 100, shopee: 100 }, { google: 600, meta: 350, shopee: 200 }, MARGIN_AWAL);
  assert.equal(Math.round(r.google + r.meta + r.shopee + r.tokped), 300);
  assert.equal(r.shopee, 60);
  assert.ok(r.google > 100);
  assert.equal(r.meta, 85); // Awasi (1,05) → 15% dipindah
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { strukEscpos } from "./struk-escpos";

test("struk ESC/POS: reset di awal, potong di akhir, ada gambar logo & terima kasih", () => {
  const u = strukEscpos({ notaNo: "JOG-0003", soldAt: "2026-12-12T13:00:00Z", cashier: "Aldi", phone: "6281312576998", points: 2,
    lines: [{ name: "Babolat RPM Blast (1.25mm) — ½ set", qty: 0.5, price: 249000 }, { name: "Jasa Stringing 4 Knots", qty: 1, price: 35000 }],
    sub: 159500, potong: 0, total: 159500, pays: [{ method: "Tunai", amount: 159500 }], paid: 200000, change: 40500 }, "Jl. Sedan Asri No.84, Sleman");
  assert.deepEqual([...u.slice(0, 2)], [0x1b, 0x40]);
  assert.deepEqual([...u.slice(-4)], [0x1d, 0x56, 66, 0]);
  const txt = Buffer.from(u).toString("latin1");
  assert.ok(txt.includes("JOG-0003") && txt.includes("Kembali") && txt.includes("0,5 x"));
  assert.equal(txt.split("\x1dv0\x00").length - 1 >= 2, true); // GS v 0 dipakai
  assert.ok(!txt.includes("½") && !txt.includes("—"));
});

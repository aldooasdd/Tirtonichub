import { test } from "node:test";
import assert from "node:assert/strict";
import { hargaAfiliator, hitungUntung } from "./afiliasi";

test("harga affiliator", () => {
  assert.equal(hargaAfiliator(1_000_000, 10), 900_000);
  assert.equal(hargaAfiliator(99_999, 15), 84_999);
  assert.equal(hargaAfiliator(500_000, 0), 500_000);
  assert.equal(hargaAfiliator(500_000, 150), 0); // dibatasi 100%
});

test("untung & validasi harga jual", () => {
  assert.deepEqual(hitungUntung([{ qty: 2, hargaJual: 950_000, hargaAfiliator: 900_000 }, { qty: 1, hargaJual: 100_000, hargaAfiliator: 100_000 }]), { ok: true, subtotal: 2_000_000, untung: 100_000 });
  assert.equal(hitungUntung([{ qty: 1, hargaJual: 899_999, hargaAfiliator: 900_000 }]).ok, false);
  assert.equal(hitungUntung([{ qty: 0, hargaJual: 1, hargaAfiliator: 1 }]).ok, false);
});

test("ringkasan dashboard & payout", async () => {
  const { ringkasAfiliasi } = await import("./afiliasi");
  const now = new Date("2026-12-08T05:00:00Z");
  const d = (s: string) => new Date(s);
  const r = ringkasAfiliasi([
    { createdAt: d("2026-12-08T01:00:00Z"), status: "DELIVERED", untung: 100, subtotal: 1000, dibayarAt: null, withdrawId: null, items: [{ qty: 2 }] },
    { createdAt: d("2026-12-08T02:00:00Z"), status: "CANCELLED", untung: 999, subtotal: 9999, dibayarAt: null, withdrawId: null, items: [{ qty: 5 }] },
    { createdAt: d("2026-12-02T02:00:00Z"), status: "DELIVERED", untung: 70, subtotal: 700, dibayarAt: null, withdrawId: "w1", items: [{ qty: 1 }] },
    { createdAt: d("2026-12-01T02:00:00Z"), status: "DELIVERED", untung: 50, subtotal: 500, dibayarAt: d("2026-12-05T03:00:00Z"), withdrawId: "w0", items: [{ qty: 1 }] },
    { createdAt: d("2026-11-20T02:00:00Z"), status: "DELIVERED", untung: 30, subtotal: 300, dibayarAt: d("2026-11-25T03:00:00Z"), withdrawId: "wx", items: [{ qty: 1 }] },
  ], now);
  assert.equal(r.hari.length, 90);
  assert.deepEqual(r.hari.at(-1), { tgl: "2026-12-08", terjual: 2, untung: 100 });
  assert.equal(r.saldo, 100);
  const lunas = ringkasAfiliasi([{ createdAt: now, status: "PAID", untung: 40, subtotal: 400, dibayarAt: null, withdrawId: null, items: [] }], now);
  assert.equal(lunas.saldo, 0); // baru bisa ditarik saat barang sampai
  assert.equal(lunas.tertahan, 40); // tapi komisi sudah tercatat sejak transfer masuk
  assert.equal(r.totalPenjualan, 2500);
  assert.equal(r.diproses, 70);
  assert.equal(r.prevPayout, 50);
});

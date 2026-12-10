import { test } from "node:test";
import assert from "node:assert/strict";
import { teksGrupWeb } from "./grup-web";

test("format kabar grup pesanan web (tanpa email)", () => {
  const t = teksGrupWeb({ sn: "INV-1", preorder: false, paidAt: "", items: ["2x Bola - Kuning"], foto: [], total: 150000, kupon: "HEMAT", diskon: 10000, payment: "QRIS", nama: "Budi", phone: "0812", address: "Jl. A, Jogja", note: null });
  assert.match(t, /Invoice : INV-1\nOrder :\n- 2x Bola - Kuning\nTotal : Rp 150\.000\nKupon : HEMAT \(-Rp 10\.000\)\nMetode bayar : QRIS/);
  assert.doesNotMatch(t, /Email/);
});

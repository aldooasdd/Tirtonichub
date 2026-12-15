import { test } from "node:test";
import assert from "node:assert";
import { shopeeIncome } from "./shopee";

test("shopeeIncome: rincian potongan menjumlah ke dana cair", () => {
  const e = shopeeIncome({ original_price: 75000, escrow_amount: 64000, commission_fee: 6000, service_fee: 3500, seller_transaction_fee: 1500, final_shipping_fee: 0 });
  assert.strictEqual(e.fee, 11000);
  assert.deepStrictEqual(e.finance.lines.map((l) => [l.label, l.amount]), [["Biaya administrasi", -6000], ["Biaya layanan", -3500], ["Biaya transaksi", -1500]]);
  const f = shopeeIncome({ original_price: 100000, escrow_amount: 85000, commission_fee: 8000 });
  assert.deepStrictEqual(f.finance.lines.at(-1), { group: "potongan", key: "lain", label: "Diskon & penyesuaian lain", amount: -7000 });
  assert.strictEqual(f.finance.revenue + f.finance.feeTax + f.finance.shipping, f.finance.settlement);
});

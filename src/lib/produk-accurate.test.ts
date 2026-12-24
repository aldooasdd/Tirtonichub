import { test } from "node:test";
import assert from "node:assert/strict";
import { gabungAccurate, skuAcc } from "./produk-accurate";

test("gabung barang + stok per gudang + foto pertama", () => {
  const [a, b] = gabungAccurate(
    [
      { id: 1, no: "109892", name: " Asics FF 3 - 39 ", upcNo: "4571633870613", unitPrice: 2999000, detailItemImage: [{ fileName: "/b.jpg", seq: 1 }, { fileName: "/a.jpg", seq: 0 }] },
      { id: 2, no: "100026", name: "NB 996", upcNo: " ", unitPrice: 0, detailItemImage: null },
    ],
    [{ gudang: "Gudang Jogja", id: 1, quantity: 3 }, { gudang: "Gudang Solo", id: 1, quantity: -1 }],
  );
  assert.deepEqual(a, { id: 1, no: "109892", upc: "4571633870613", name: "Asics FF 3 - 39", harga: 2999000, stok: { "Gudang Jogja": 3, "Gudang Solo": -1 }, fotoAcc: "/a.jpg" });
  assert.deepEqual(b, { id: 2, no: "100026", upc: null, name: "NB 996", harga: null, stok: {}, fotoAcc: null });
  assert.equal(skuAcc(b), "100026");
});

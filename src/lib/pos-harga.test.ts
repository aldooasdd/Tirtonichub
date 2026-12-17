import { test } from "node:test";
import assert from "node:assert/strict";
import { bacaDaftarBarang, petakanHarga } from "./pos-harga";

test("baca ekspor Accurate & petakan ke SKU Hub", () => {
  const rows = [
    ["Daftar Barang"],
    ["No.", "Kode Barang", "Nama Barang", "UPC/Barcode", "Def. Hrg. Jual Satuan #1", "Non Aktif"],
    [1, "109213", "Tank Top - M", "8901234567890", "899,000", "Tidak"],
    [2, "A-2", "Grip", "", 35000, "Tidak"],
    [3, "A-3", "Bonus", "", 0, "Tidak"],
    [4, "A-4", "Lama", "", 10000, "Ya"],
    [5, "sku-x", "Senar", "", 209000, "Tidak"],
  ];
  const list = bacaDaftarBarang(rows);
  assert.equal(list.length, 3);
  const m = petakanHarga(list, new Set(["8901234567890", "sku-x", "grip-1"]), new Map([["A-2", "grip-1"]]));
  assert.deepEqual(m, { "8901234567890": 899000, "grip-1": 35000, "sku-x": 209000 });
});

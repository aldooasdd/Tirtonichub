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

test("baca stok per gudang & petakan gudang ke cabang", async () => {
  const { bacaStok, cabangDari } = await import("./pos-harga");
  const rows = [
    ["No.", "Kode Barang", "Nama Barang", "UPC/Barcode", "Gudang Saldo Awal", "Kuantitas Saldo Awal", "Non Aktif"],
    [1, "A", "Celana - S", "", "Gudang Jogja", "1.000000", "Tidak"],
    [2, "A", "Celana - S", "", "Gudang Semarang", 2, "Tidak"],
    [3, "B", "Kaos", "", "", "", "Tidak"],
  ];
  const s = bacaStok(rows);
  assert.equal(s.length, 3);
  assert.equal(s[0].qty, 1);
  const toko = [{ id: "j", label: "Jogja" }, { id: "s", label: "Semarang" }];
  assert.equal(cabangDari("Gudang Jogja", toko), "j");
  assert.equal(cabangDari("Simpanan FOC Brand", toko), null);
});

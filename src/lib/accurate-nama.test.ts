import { strict as assert } from "node:assert";
import { AMBANG_CARI, kataCari, namaAccGrup, skorCari } from "./accurate-nama";

const upc = (u: string | null) => ({ "111": "Senar A - 17" } as Record<string, string>)[u ?? ""] ?? null;
const hpp = new Map([["222", "Raket B (HPP)"]]);
assert.equal(namaAccGrup(["111"], [], hpp, upc), "Senar A - 17"); // SKU = UPC
assert.equal(namaAccGrup([], [{ upc: "111", nama: "lain" }], hpp, upc), "Senar A - 17"); // saran UPC dulu
assert.equal(namaAccGrup([], [{ upc: null, nama: " Grip C " }], hpp, upc), "Grip C"); // saran nama
assert.equal(namaAccGrup(["222"], [], hpp, upc), "Raket B (HPP)"); // lewat HPP
assert.equal(namaAccGrup(["999"], [], hpp, upc), null);

// Nama Accurate vs marketplace beda warna → tetap ketemu (≥ ambang), barang lain tidak.
const q = kataCari("Sepatu Asics FF 3 - White Coffee - 39");
assert.deepEqual(q, ["sepatu", "asics", "ff", "3", "white", "coffee", "39"]);
assert.ok(skorCari(q, "Sepatu Tenis Asics Court FF 3 Pink Tennis BNIB ORIGINAL Ukuran Sepatu: 39") >= AMBANG_CARI);
assert.ok(skorCari(q, "Senar Babolat RPM Blast 1.25mm") < AMBANG_CARI);
assert.equal(skorCari(kataCari("rpm"), "Senar Babolat RPM Blast"), 1);

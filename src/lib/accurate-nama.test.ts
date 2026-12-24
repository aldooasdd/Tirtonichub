import { strict as assert } from "node:assert";
import { namaAccGrup } from "./accurate-nama";

const upc = (u: string | null) => ({ "111": "Senar A - 17" } as Record<string, string>)[u ?? ""] ?? null;
const hpp = new Map([["222", "Raket B (HPP)"]]);
assert.equal(namaAccGrup(["111"], [], hpp, upc), "Senar A - 17"); // SKU = UPC
assert.equal(namaAccGrup([], [{ upc: "111", nama: "lain" }], hpp, upc), "Senar A - 17"); // saran UPC dulu
assert.equal(namaAccGrup([], [{ upc: null, nama: " Grip C " }], hpp, upc), "Grip C"); // saran nama
assert.equal(namaAccGrup(["222"], [], hpp, upc), "Raket B (HPP)"); // lewat HPP
assert.equal(namaAccGrup(["999"], [], hpp, upc), null);

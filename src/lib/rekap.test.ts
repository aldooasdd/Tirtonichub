import { test } from "node:test";
import assert from "node:assert/strict";
import { durasi, rentangBulan, waktuBalas } from "./rekap";

const M = 60_000;
test("waktu balas: dari pesan pertama yang menunggu, abaikan balasan otomatis", () => {
  const r = waktuBalas([
    { thread: "a", masuk: true, at: 0 },
    { thread: "a", masuk: true, at: 2 * M }, // masih menunggu, hitung dari pesan pertama
    { thread: "a", masuk: false, at: 3 * M, otomatis: true }, // auto-reply bukan balasan
    { thread: "a", masuk: false, at: 10 * M },
    { thread: "b", masuk: true, at: 0 },
    { thread: "b", masuk: false, at: 20 * M },
    { thread: "c", masuk: true, at: 0 }, // tidak dibalas
  ]);
  assert.deepEqual(r, { rata: 15 * M, median: 20 * M, n: 2, tidakDibalas: 1 });
});

test("rentang bulan WIB & format durasi", () => {
  const { dari, sampai } = rentangBulan("2026-12");
  assert.equal(dari.toISOString(), "2026-11-30T17:00:00.000Z");
  assert.equal(sampai.toISOString(), "2026-12-31T17:00:00.000Z");
  assert.equal(durasi(80 * M), "1 jam 20 mnt");
  assert.equal(durasi(null), "-");
});

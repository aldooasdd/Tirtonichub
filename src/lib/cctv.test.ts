import { test } from "node:test";
import assert from "node:assert/strict";
import { cabangKamera, kunciFoto, perJam } from "./cctv";

test("ringkasan per jam WIB: kamera dalam dijumlah per menit lalu dirata-rata", () => {
  const at = (h: number, m: number) => new Date(Date.UTC(2026, 11, 24, h - 7, m));
  const r = perJam([
    { kamera: "TRT JOG - Store 2", at: at(10, 0), maks: 2, rata: 1 },
    { kamera: "TRT JOG - Store 3", at: at(10, 0), maks: 3, rata: 2 },
    { kamera: "TRT JOG - Store 2", at: at(10, 1), maks: 1, rata: 1 },
    { kamera: "TRT JOG - Depan 2", at: at(10, 0), maks: 4, rata: 4 },
  ]);
  assert.deepEqual(r, [{ jam: 10, dalam: 2, depan: 4 }]);
  assert.equal(kunciFoto("TRT JOG - Store 2"), "cctv/trt-jog-store-2.jpg");
});

test("cabang dari nama kamera", () => {
  assert.equal(cabangKamera("TRT - JOG Depan 1"), "Jogja");
  assert.equal(cabangKamera("TRT SOC - Store 3"), "Solo");
  assert.equal(cabangKamera("TRT SMG - 2"), "Semarang");
});

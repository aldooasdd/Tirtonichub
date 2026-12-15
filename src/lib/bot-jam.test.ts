import { test } from "node:test";
import assert from "node:assert";
import { jamBot } from "@/lib/bot-jam";

test("jam jaga bot lewat tengah malam (WIB)", () => {
  const wib = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 15, (h + 17) % 24, m));
  assert.equal(jamBot(wib(21), "21:00", "09:00"), true);
  assert.equal(jamBot(wib(2), "21:00", "09:00"), true);
  assert.equal(jamBot(wib(8, 59), "21:00", "09:00"), true);
  assert.equal(jamBot(wib(9), "21:00", "09:00"), false);
  assert.equal(jamBot(wib(20, 59), "21:00", "09:00"), false);
  assert.equal(jamBot(wib(13), "12:00", "14:00"), true);
});

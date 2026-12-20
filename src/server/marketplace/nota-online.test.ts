import { test } from "node:test";
import assert from "node:assert";
import { cabangBarang, cocokCabang, parseReplyGrup, pilihShift, samaBarang } from "./nota-online";

const B = [{ name: "Tirtonic Jogja" }, { name: "Tirtonic Solo" }, { name: "Tirtonic Semarang" }];

test("cocokCabang", () => {
  assert.strictEqual(cocokCabang("Jogja", B)?.name, "Tirtonic Jogja");
  assert.strictEqual(cocokCabang(" solo ", B)?.name, "Tirtonic Solo");
  assert.strictEqual(cocokCabang("SEMARANG!", B)?.name, "Tirtonic Semarang");
  assert.strictEqual(cocokCabang("tirtonic", B), null); // lebih dari satu
  assert.strictEqual(cocokCabang("ok siap kak dikirim", B), null);
  assert.strictEqual(cocokCabang("jk", B), null);
  assert.strictEqual(cocokCabang("dari jogja", B)?.name, "Tirtonic Jogja");
  assert.strictEqual(cocokCabang("Solo ya kak", B)?.name, "Tirtonic Solo");
  assert.strictEqual(cocokCabang("jogja solo", B), null);
  assert.strictEqual(cocokCabang("jogjaa", B), null);
  assert.strictEqual(cocokCabang("yogya", [{ name: "Tirtonic Yogyakarta" }])?.name, "Tirtonic Yogyakarta");
  assert.strictEqual(cocokCabang("jogja", [{ name: "Tirtonic Yogyakarta" }])?.name, "Tirtonic Yogyakarta");
});

test("parseReplyGrup", () => {
  assert.deepStrictEqual(parseReplyGrup({ chat_id: "123@g.us", message: { text: "jogja", id: "B", replied_id: "A" } }), { chat: "123@g.us", rep: "A", text: "jogja", id: "B" });
  assert.deepStrictEqual(parseReplyGrup({ event: "message", payload: { chat_id: "9@g.us", body: "solo", replied_to_id: "X" } }), { chat: "9@g.us", rep: "X", text: "solo" });
  assert.strictEqual(parseReplyGrup({ chat_id: "628@s.whatsapp.net", message: { text: "jogja", replied_id: "A" } }), null);
  assert.strictEqual(parseReplyGrup({ chat_id: "1@g.us", message: { text: "jogja" } }), null);
  assert.deepStrictEqual(parseReplyGrup({ from: "628@s.whatsapp.net in 1203@g.us", message: { text: "jogja", replied_id: "A" } }), { chat: "1203@g.us", rep: "A", text: "jogja" });
});

test("pilihShift", () => {
  const R = [{ code: "P", u: "a" }, { code: "S", u: "b" }, { code: "LONG", u: "c" }, { code: "O", u: "d" }, { code: "CUTI", u: "e" }];
  assert.deepStrictEqual(pilihShift(R, "10:00").map((r) => r.u), ["a", "c"]);
  assert.deepStrictEqual(pilihShift(R, "15:00").map((r) => r.u), ["a", "b", "c"]);
  assert.deepStrictEqual(pilihShift(R, "22:30").map((r) => r.u), ["a", "b", "c"]); // di luar jam → semua yang masuk
  assert.deepStrictEqual(pilihShift([{ code: "O" }], "10:00"), []);
});

test("pisah per produk: cocokkan nama foto ↔ barang pesanan", () => {
  assert.ok(samaBarang("Sepatu Asics Gel Resolution X - 42", "Sepatu Asics Gel Resolution X - 42"));
  assert.ok(samaBarang("Raket Babolat Pure Aero", "Raket Babolat Pure Aero (Grip 2)")); // web: caption tanpa varian
  assert.ok(!samaBarang("Raket Babolat Pure Aero", "Senar Luxilon ALU"));
  const p = { sepatuasicsgelresolutionx42: { b: "jogja" } };
  assert.strictEqual(cabangBarang(p, "Sepatu Asics Gel Resolution X - 42")?.b, "jogja");
  assert.strictEqual(cabangBarang(p, "Bola Head Tour XT"), null);
});

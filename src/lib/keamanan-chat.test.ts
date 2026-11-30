import { test } from "node:test";
import assert from "node:assert";
import { cekChat, daftarResmi, normNomor } from "./keamanan-chat";

const R = { rekening: ["123-456-7890"], nomor: ["0812 1111 2222"] };
const jenis = (t: ReturnType<typeof cekChat>) => t.map((x) => `${x.jenis}:${x.nilai}`);

test("rekening asing dilaporkan, rekening resmi tidak", () => {
  assert.deepEqual(jenis(cekChat("Transfer ke BCA 987 654 3210 a.n Budi ya kak", { dir: "out", ...R })), ["rekening:9876543210"]);
  assert.deepEqual(cekChat("Silakan transfer ke BCA 1234567890 a.n Tirtonic", { dir: "out", ...R }), []);
  assert.deepEqual(jenis(cekChat("rek mandiri: 1310-0123-4567-8", { dir: "out", ...R })), ["rekening:1310012345678"]);
});

test("bukan rekening: resi, harga, nomor tanpa konteks bank", () => {
  assert.deepEqual(cekChat("No resi JNE 012345678901 ya kak", { dir: "out", ...R }), []);
  assert.deepEqual(cekChat("Total transfer Rp 12.500.000 ya", { dir: "out", ...R }), []);
  assert.deepEqual(cekChat("Pesanan INV-20261130 sudah dikirim", { dir: "out", ...R }), []);
  assert.deepEqual(cekChat("Harga 2.399.000 kak, ready", { dir: "out", ...R }), []);
});

test("nomor pribadi: wa.me selalu, nomor HP perlu konteks", () => {
  assert.deepEqual(jenis(cekChat("chat ke wa.me/6289912345678 aja kak", { dir: "out", ...R })), ["nomor:6289912345678"]);
  assert.deepEqual(jenis(cekChat("bayar via dana 0899-1234-5678", { dir: "out", ...R })), ["nomor:6289912345678"]);
  assert.deepEqual(cekChat("hubungi admin 0812-1111-2222", { dir: "out", ...R }), []); // nomor resmi
  assert.deepEqual(cekChat("nomor kakak 089912345678 sudah kami catat", { dir: "out", ...R }), []); // tanpa konteks
  assert.deepEqual(cekChat("wa ke 089912345678 ya", { dir: "out", kontak: "6289912345678", ...R }), []); // nomor pelanggan sendiri
});

test("frasa curiga", () => {
  assert.deepEqual(jenis(cekChat("Kak langsung ke saya aja biar murah, jangan lewat shopee", { dir: "out", ...R })), ["frasa:langsung ke saya", "frasa:jangan lewat shopee"]);
});

test("pesan masuk: hanya 'sudah transfer' + rekening asing", () => {
  assert.deepEqual(jenis(cekChat("udah tf ke bri 0021 0100 1234 567 kak", { dir: "in", ...R })), ["rekening:002101001234567"]);
  assert.deepEqual(cekChat("rekening bca nya berapa kak? 1234567890?", { dir: "in", ...R }), []);
  assert.deepEqual(cekChat("jangan lewat toko ya", { dir: "in", ...R }), []);
  assert.deepEqual(cekChat("sudah transfer ke bca 1234567890", { dir: "in", ...R }), []); // rekening resmi
});

test("daftar resmi & normalisasi", () => {
  assert.equal(normNomor("+62 812-1111"), "628121111");
  assert.equal(normNomor("0812"), "62812");
  assert.deepEqual(daftarResmi({ KEAMANAN_REKENING: "1, 2 ", KEAMANAN_NOMOR: "" }), { rekening: ["1", "2"], nomor: [] });
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { durasi, persen, saranInsight, slugDariHref, type Ringkas } from "./artikel-insight";

const R = (o: Partial<Ringkas>): Ringkas => ({
  kunjungan: 0, pengunjung: 0, sumber: [], kota: [], provinsi: [], perangkat: [],
  baca: { median: 0, rata: 0, terukur: 0, bucket: [], tuntas: 0 }, scroll: [], klikProduk: 0, bukaKatalog: 0, bukaTopik: 0, produk: [], harian: [], ...o,
});

test("durasi & persen", () => {
  assert.equal(durasi(45), "45 dtk");
  assert.equal(durasi(100), "1 mnt 40 dtk");
  assert.equal(durasi(120), "2 mnt");
  assert.equal(persen(1, 4), "25%");
  assert.equal(persen(1, 0), "–");
  assert.equal(slugDariHref("https://www.tirtonic.com/articles/raket-kontrol"), "raket-kontrol");
});

test("saranInsight: kosong, data sedikit, asal langsung, lama baca, katalog", () => {
  assert.deepEqual(saranInsight(R({})), ["Belum ada kunjungan yang tercatat pada rentang ini."]);
  const s = saranInsight(
    R({
      kunjungan: 50,
      sumber: [{ label: "Langsung", n: 25 }, { label: "Google", n: 20 }, { label: "ChatGPT", n: 5 }],
      kota: [{ label: "Tidak diketahui", n: 10 }, { label: "Yogyakarta", n: 20 }],
      baca: { median: 90, rata: 100, terukur: 40, bucket: [{ label: "< 10 dtk", n: 5 }], tuntas: 10 },
      scroll: [{ label: "≥ 75%", n: 20 }],
      bukaKatalog: 12, bukaTopik: 4,
    }),
    180,
  );
  assert.ok(s[0].startsWith("Asal terbesar: Langsung (50%"));
  assert.ok(s.some((x) => x.includes("?src=wa")));
  assert.ok(s.some((x) => x.includes("5 kunjungan datang dari asisten AI")));
  assert.ok(s.some((x) => x.includes("Yogyakarta (40%)")));
  assert.ok(s.some((x) => x.includes("1 mnt 30 dtk, sekitar 50% dari perkiraan waktu baca 3 mnt")));
  assert.ok(s.some((x) => x.includes("24% pembaca lanjut membuka katalog; 8%")));
  assert.ok(s.some((x) => x.includes("di luar topik")));
  assert.ok(saranInsight(R({ kunjungan: 3, sumber: [{ label: "Google", n: 3 }] }))[0].includes("Data masih sedikit"));
  assert.ok(saranInsight(R({ kunjungan: 30, sumber: [{ label: "Google", n: 30 }] })).some((x) => x.includes("Belum ada pembaca yang lanjut")));
});

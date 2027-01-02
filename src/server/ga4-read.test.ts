import { test } from "node:test";
import assert from "node:assert/strict";
import { slugArtikel, gabung } from "./ga4-read";

test("slugArtikel", () => {
  assert.equal(slugArtikel("/articles/nike-vapor-12"), "nike-vapor-12");
  assert.equal(slugArtikel("/articles/nike-vapor-12?utm=x"), "nike-vapor-12");
  assert.equal(slugArtikel("/articles/nike-vapor-12/"), "nike-vapor-12");
  assert.equal(slugArtikel("/product/sepatu"), null);
  assert.equal(slugArtikel("/articles/a/b"), null);
});

const row = (dims: string[], mets: (string | number)[]) => ({
  dimensionValues: dims.map((value) => ({ value })),
  metricValues: mets.map((v) => ({ value: String(v) })),
});

test("gabung: merge views + atribusi landing", () => {
  const views = [row(["/articles/x"], [100]), row(["/articles/y"], [40]), row(["/product/z"], [999])];
  const landing = [row(["/articles/x?src=ig"], [50, 5, 10_000_000]), row(["/articles/x"], [30, 1, 2_000_000])];
  const out = gabung(views, landing);
  const x = out.find((b) => b.slug === "x")!;
  assert.equal(x.views, 100);
  assert.equal(x.sesi, 80); // 50 + 30 (query & non-query digabung per slug)
  assert.equal(x.pembelian, 6);
  assert.equal(x.omzet, 12_000_000);
  assert.equal(x.conv, 6 / 80);
  const y = out.find((b) => b.slug === "y")!;
  assert.equal(y.views, 40);
  assert.equal(y.pembelian, 0);
  assert.equal(y.conv, 0);
  assert.equal(out[0].slug, "x"); // urut omzet desc
});

test("gabungDetail: views, users, rata baca, asal/kota/perangkat per artikel", async () => {
  const { gabungDetail, labelSumberGa4 } = await import("./ga4-read");
  const m = gabungDetail(
    [row(["/articles/x"], [100, 40, 4000]), row(["/articles/x?src=ig"], [20, 10, 1000]), row(["/shop"], [5, 5, 5])],
    [row(["/articles/x", "google"], [70]), row(["/articles/x", "(direct)"], [30]), row(["/articles/x", "l.instagram.com"], [20])],
    [row(["/articles/x", "Yogyakarta"], [60]), row(["/articles/x", "(not set)"], [60])],
    [row(["/articles/x", "mobile"], [90]), row(["/articles/x", "desktop"], [30])],
  );
  const x = m.get("x")!;
  assert.equal(x.views, 120);
  assert.equal(x.users, 50);
  assert.equal(x.bacaRata, 100); // 5000 detik / 50 pengguna
  assert.deepEqual(x.sumber[0], { label: "Google", n: 70 });
  assert.equal(x.sumber.find((s) => s.label === "Instagram")?.n, 20);
  assert.equal(x.kota.find((k) => k.label === "Tidak diketahui")?.n, 60);
  assert.deepEqual(x.perangkat[0], { label: "HP", n: 90 });
  assert.equal(m.has("shop"), false);
  assert.equal(labelSumberGa4("chatgpt.com"), "ChatGPT");
});

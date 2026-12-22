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

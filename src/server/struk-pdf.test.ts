import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { buatStrukPdf } from "./struk-pdf";

test("nota PDF valid: senar 0,5 + Split", async () => {
  const pdf = await buatStrukPdf({
    notaNo: "JOG-0123", soldAt: new Date("2026-12-12T10:25:00Z"), cabang: "Tirtonic Jogja",
    alamat: "Jl. Sedan Asri No.84, Waras, Sariharjo, Kec. Ngaglik, Kabupaten Sleman, Daerah Istimewa Yogyakarta 55581",
    kasir: "Rina", phone: "081234567890",
    lines: [
      { name: "Babolat Pure Aero 2023 - Grip 2", qty: 1, price: 3899000 },
      { name: "Senar Tenis Yonex Polytour Spin Potongan Reel 12m - 1.25", qty: 0.5, price: 85000 },
      { name: "Grip Tennis Wilson Overgrip Pro × Putih", qty: 3, price: 25000 },
    ],
    sub: 4016500, potong: 100000, total: 3916500,
    pays: [{ method: "Tunai", amount: 1000000 }, { method: "Debit BCA", amount: 2916500 }],
    change: 0, points: 42,
  });
  assert.equal(Buffer.from(pdf.slice(0, 4)).toString(), "%PDF");
  if (process.env.SIMPAN_PDF) await writeFile(process.env.SIMPAN_PDF, pdf);
});

// Nota POS sebagai PDF (dikirim ke WA pelanggan). Isi sama dengan struk cetak 80 mm: gaya mesin ketik (Courier), monospasi.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { IG_STRUK, SLOGAN_STRUK, WA_ADMIN, alamatPendek, fmtQty, linkRiwayat } from "@/lib/pos-rules";

export type NotaPdf = {
  notaNo: string;
  soldAt: Date;
  cabang: string;
  alamat?: string | null;
  kasir: string;
  phone?: string | null;
  lines: { name: string; qty: number; price: number; note?: string | null }[];
  sub: number;
  potong: number;
  total: number;
  pays: { method: string; amount: number }[];
  change: number;
  points: number;
};

const MM = 72 / 25.4;
const W = 80 * MM; // lebar kertas
const M = 4 * MM; // margin kiri-kanan
const FS = 8; // ukuran huruf isi
const COLS = Math.floor((W - 2 * M) / (FS * 0.6)); // Courier: lebar huruf 0,6 × ukuran
const rp = (n: number) => n.toLocaleString("id-ID");
/** Font standar PDF hanya WinAnsi: ganti karakter di luar itu. */
const aman = (s: string) => s.replace(/[×]/g, "x").replace(/[·•]/g, "-").replace(/[−–—]/g, "-").replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
/** "kiri ........ kanan" selebar n kolom. */
const titik = (a: string, b: string, n = COLS) => `${a} ${".".repeat(Math.max(1, n - a.length - b.length - 2))} ${b}`;
const bungkus = (s: string, n = COLS) => {
  const out: string[] = [];
  let cur = "";
  for (const w of s.split(/\s+/).filter(Boolean)) {
    if (cur && (cur + " " + w).length > n) (out.push(cur), (cur = ""));
    cur = cur ? `${cur} ${w}` : w;
    while (cur.length > n) (out.push(cur.slice(0, n)), (cur = cur.slice(n)));
  }
  if (cur) out.push(cur);
  return out;
};

type Op =
  | { t: "teks"; s: string; size: number; bold?: boolean; align?: "l" | "c" | "r" }
  | { t: "dua"; a: string; b: string; size: number; bold?: boolean }
  | { t: "garis" }
  | { t: "logo" }
  | { t: "qr" }
  | { t: "jarak"; h: number };

export async function buatStrukPdf(n: NotaPdf): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const [reg, bold, ital] = await Promise.all([doc.embedFont(StandardFonts.Courier), doc.embedFont(StandardFonts.CourierBold), doc.embedFont(StandardFonts.TimesRomanBoldItalic)]);
  const logo = await readFile(path.join(process.cwd(), "public", "struk-logo.png")).then((b) => doc.embedPng(b)).catch(() => null);
  const logoW = (W - 2 * M) * 0.6;
  const logoH = logo ? (logo.height / logo.width) * logoW : 0;
  const link = linkRiwayat(n.phone);
  const qr = QRCode.create(link, { errorCorrectionLevel: "M" }).modules;
  const qrW = 30 * MM;

  const tgl = n.soldAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "");
  const ops: Op[] = [
    { t: "dua", a: "STRUK", b: `No. ${n.notaNo}`, size: FS, bold: true },
    { t: "jarak", h: 6 },
    ...(logo ? [{ t: "logo" } as Op, { t: "jarak", h: 6 } as Op] : [{ t: "teks", s: "TIRTONIC TENNIS STORE", size: 12, bold: true, align: "c" } as Op]),
    ...(n.alamat ? bungkus(alamatPendek(n.alamat), Math.floor((W - 2 * M) / (7 * 0.6))).map((s): Op => ({ t: "teks", s, size: 7, align: "c" })) : []),
    { t: "garis" },
    { t: "teks", s: tgl, size: FS, bold: true, align: "c" },
    { t: "teks", s: `Kasir: ${n.kasir}`, size: 7, align: "c" },
    ...(n.phone?.replace(/\D/g, "") ? [{ t: "teks" as const, s: `Pelanggan: ${n.phone.replace(/\D/g, "")}`, size: 7, align: "c" as const }] : []),
    { t: "garis" },
  ];
  for (const l of n.lines) {
    for (const s of bungkus(aman(l.name))) ops.push({ t: "teks", s, size: FS });
    if (l.note) for (const s of bungkus(aman(`  Ket: ${l.note}`))) ops.push({ t: "teks", s, size: FS });
    ops.push({ t: "teks", s: titik(`  ${fmtQty(l.qty)} x ${rp(l.price)}`, rp(Math.round(l.qty * l.price))), size: FS }, { t: "jarak", h: 3 });
  }
  ops.push({ t: "garis" }, { t: "teks", s: titik("Subtotal", rp(n.sub)), size: FS });
  if (n.potong > 0) ops.push({ t: "teks", s: titik("Potongan", `-${rp(n.potong)}`), size: FS });
  ops.push({ t: "jarak", h: 2 }, { t: "dua", a: "TOTAL:", b: `Rp${rp(n.total)}`, size: 12, bold: true }, { t: "jarak", h: 2 });
  for (const p of n.pays) ops.push({ t: "teks", s: titik(aman(p.method), rp(p.amount)), size: FS });
  if (n.change > 0) ops.push({ t: "teks", s: titik("Kembali", rp(n.change)), size: FS });
  ops.push({ t: "garis" });
  if (n.points) ops.push({ t: "teks", s: `Poin didapat: +${n.points}`, size: 7, align: "c" });
  ops.push(
    { t: "teks", s: SLOGAN_STRUK, size: FS, bold: true, align: "c" },
    { t: "jarak", h: 4 },
    { t: "qr" },
    { t: "teks", s: link === linkRiwayat() ? "tirtonic.com" : "Scan: riwayat belanja & poin kamu", size: 7, align: "c" },
    { t: "jarak", h: 6 },
    { t: "teks", s: "Terima kasih!", size: 20, align: "c" },
    { t: "jarak", h: 4 },
    { t: "teks", s: "Tukar/retur maks. 7 hari dengan struk ini.", size: 7, align: "c" },
    { t: "teks", s: "Barang belum dipakai & label utuh.", size: 7, align: "c" },
    { t: "jarak", h: 6 },
    { t: "dua", a: `WA ${WA_ADMIN[0]}`, b: `WA ${WA_ADMIN[1]}`, size: 7, bold: true },
    { t: "teks", s: `IG ${IG_STRUK}`, size: 7, align: "c" },
    { t: "teks", s: "www.tirtonic.com", size: 7, align: "c" },
  );

  const tinggi = (o: Op) =>
    o.t === "teks" || o.t === "dua" ? o.size * 1.35 : o.t === "garis" ? 10 : o.t === "logo" ? logoH + 6 : o.t === "qr" ? qrW + 8 : o.h;
  const H = ops.reduce((a, o) => a + tinggi(o), 0) + 2 * 5 * MM;
  const page = doc.addPage([W, H]);
  const hitam = rgb(0, 0, 0);
  let y = H - 5 * MM;
  for (const o of ops) {
    const h = tinggi(o);
    if (o.t === "teks") {
      const f = o.s === "Terima kasih!" ? ital : o.bold ? bold : reg;
      const w = f.widthOfTextAtSize(o.s, o.size);
      const x = o.align === "c" ? (W - w) / 2 : o.align === "r" ? W - M - w : M;
      page.drawText(o.s, { x, y: y - o.size, size: o.size, font: f, color: hitam });
    } else if (o.t === "dua") {
      const f = o.bold ? bold : reg;
      page.drawText(aman(o.a), { x: M, y: y - o.size, size: o.size, font: f, color: hitam });
      const b = aman(o.b);
      page.drawText(b, { x: W - M - f.widthOfTextAtSize(b, o.size), y: y - o.size, size: o.size, font: f, color: hitam });
    } else if (o.t === "garis") {
      page.drawLine({ start: { x: M, y: y - h / 2 }, end: { x: W - M, y: y - h / 2 }, thickness: 1, color: hitam, dashArray: [3, 2] });
    } else if (o.t === "logo" && logo) {
      page.drawImage(logo, { x: (W - logoW) / 2, y: y - logoH, width: logoW, height: logoH });
    } else if (o.t === "qr") {
      const s = qrW / qr.size;
      const x0 = (W - qrW) / 2;
      const y0 = y - 4;
      for (let r = 0; r < qr.size; r++) for (let c = 0; c < qr.size; c++) if (qr.get(c, r)) page.drawRectangle({ x: x0 + c * s, y: y0 - (r + 1) * s, width: s + 0.3, height: s + 0.3, color: hitam }); // +0.3: tanpa celah antar modul saat dirender
    }
    y -= h;
  }
  return doc.save();
}

import { LOGO, TERIMA_KASIH } from "@/lib/struk-gambar";
import { IG_STRUK, SLOGAN_STRUK, WA_ADMIN, alamatPendek, fmtQty, linkRiwayat, nilaiBaris } from "@/lib/pos-rules";

/** Data struk (sama dengan struk cetak di /pos). */
export type StrukEscpos = {
  notaNo: string; soldAt: string; cashier: string; phone?: string | null; points?: number;
  label?: string; // pojok kiri atas: "STRUK" (toko) | SHPP / TKPD / WEB (pesanan online)
  lines: { name: string; qty: number; price: number }[];
  sub: number; potong: number; total: number; pays: { method: string; amount: number }[]; paid: number; change: number;
};

const W = 48; // 80 mm, font A = 48 kolom
const rp = (n: number) => n.toLocaleString("id-ID");
/** Printer thermal hanya ASCII aman: buang aksen & simbol di luar ASCII. */
const ascii = (t: string) => t.normalize("NFKD").replace(/[‐-―−]/g, "-").replace(/[^\x20-\x7E]/g, "");
const kiriKanan = (a: string, b: string, isi = ".") => {
  const sisa = W - a.length - b.length;
  return sisa >= 1 ? a + isi.repeat(sisa) + b : a.slice(0, W - b.length - 1) + " " + b;
};
const bungkus = (t: string) => {
  const out: string[] = [];
  let baris = "";
  for (const k of t.split(/\s+/)) {
    if ((baris + " " + k).trim().length > W) { if (baris) out.push(baris); baris = k.slice(0, W); }
    else baris = (baris + " " + k).trim();
  }
  if (baris) out.push(baris);
  return out;
};

/** Struk → byte ESC/POS (teks, QR riwayat, potong kertas). Ringan: tanpa gambar, dikirim apa adanya oleh APK. */
export function strukEscpos(s: StrukEscpos, alamat?: string | null): Uint8Array {
  const b: number[] = [];
  const cmd = (...x: number[]) => b.push(...x);
  const teks = (t: string) => { for (const c of ascii(t)) b.push(c.charCodeAt(0)); b.push(0x0a); };
  const rata = (n: 0 | 1 | 2) => cmd(0x1b, 0x61, n);
  const tebal = (on: boolean) => cmd(0x1b, 0x45, on ? 1 : 0);
  const besar = (n: number) => cmd(0x1d, 0x21, n); // 0x00 normal, 0x11 dobel lebar+tinggi
  const garis = () => teks("-".repeat(W));
  /** Gambar 1-bit (GS v 0) per pita 64 baris supaya buffer printer aman. */
  const gambar = (g: { wb: number; h: number; b64: string }) => {
    const bin = atob(g.b64);
    for (let y0 = 0; y0 < g.h; y0 += 64) {
      const bh = Math.min(64, g.h - y0);
      cmd(0x1d, 0x76, 0x30, 0, g.wb & 0xff, g.wb >> 8, bh & 0xff, bh >> 8);
      for (let i = y0 * g.wb; i < (y0 + bh) * g.wb; i++) b.push(bin.charCodeAt(i));
    }
  };
  const t = new Date(s.soldAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "");

  cmd(0x1b, 0x40); // reset
  tebal(true); teks(kiriKanan(s.label ?? "STRUK", `No. ${s.notaNo}`, " ")); tebal(false);
  rata(1); gambar(LOGO); cmd(0x1b, 0x4a, 24); // jarak 3 mm di bawah logo
  if (alamat) bungkus(alamatPendek(alamat)).forEach(teks);
  rata(0); garis();
  rata(1); tebal(true); teks(t); tebal(false); teks(`Kasir: ${s.cashier}`); rata(0);
  garis();
  for (const l of s.lines) {
    bungkus(l.name).forEach(teks);
    teks(kiriKanan(`  ${fmtQty(l.qty)} x ${rp(l.price)} `, ` ${rp(nilaiBaris(l.price, l.qty))}`));
  }
  garis();
  teks(kiriKanan("Subtotal ", ` ${rp(s.sub)}`));
  if (s.potong > 0) teks(kiriKanan("Potongan ", ` -${rp(s.potong)}`));
  tebal(true); besar(0x01); teks(kiriKanan("TOTAL", `Rp${rp(s.total)}`, " ").slice(0, W)); besar(0); tebal(false);
  for (const p of s.pays) teks(kiriKanan(`${p.method} `, ` ${rp(s.pays.length === 1 && p.method === "Tunai" ? s.paid : p.amount)}`));
  if (s.change > 0) teks(kiriKanan("Kembali ", ` ${rp(s.change)}`));
  garis();
  rata(1);
  if (s.points) teks(`Poin didapat: +${s.points}`);
  tebal(true); teks(SLOGAN_STRUK); tebal(false); teks("");
  // QR riwayat belanja (perintah QR bawaan printer, GS ( k)
  const data = Array.from(new TextEncoder().encode(linkRiwayat(s.phone)));
  const n = data.length + 3;
  cmd(0x1d, 0x28, 0x6b, 4, 0, 0x31, 0x41, 0x32, 0); // model 2
  cmd(0x1d, 0x28, 0x6b, 3, 0, 0x31, 0x43, 7); // ukuran modul
  cmd(0x1d, 0x28, 0x6b, 3, 0, 0x31, 0x45, 0x31); // koreksi M
  cmd(0x1d, 0x28, 0x6b, n & 0xff, n >> 8, 0x31, 0x50, 0x30, ...data);
  cmd(0x1d, 0x28, 0x6b, 3, 0, 0x31, 0x51, 0x30);
  teks((s.phone ?? "").replace(/\D/g, "").length >= 10 ? "Scan: riwayat belanja & poin kamu" : "tirtonic.com");
  teks("");
  gambar(TERIMA_KASIH);
  teks("Tukar/retur maks. 7 hari dengan struk ini.");
  teks("Barang belum dipakai & label utuh.");
  rata(0); teks("");
  tebal(true); teks(kiriKanan(`WA ${WA_ADMIN[0]}`, `WA ${WA_ADMIN[1]}`, " ")); tebal(false);
  rata(1); teks(`IG ${IG_STRUK}`); teks("www.tirtonic.com"); rata(0);
  cmd(0x1b, 0x64, 4); // feed
  cmd(0x1d, 0x56, 66, 0); // potong sebagian
  return Uint8Array.from(b);
}

export const keBase64 = (u: Uint8Array) => {
  let s = "";
  for (const x of u) s += String.fromCharCode(x);
  return btoa(s);
};

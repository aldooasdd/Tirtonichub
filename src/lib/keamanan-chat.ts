// Deteksi pesan chat mencurigakan (fungsi murni, dites di keamanan-chat.test.ts):
// rekening asing, nomor HP / wa.me pribadi, frasa transaksi di luar toko.

export type Temuan = { jenis: "rekening" | "nomor" | "frasa"; cuplikan: string; nilai: string };

const BANK = /\b(bca|bri|bni|mandiri|bsi|cimb|permata|jago|seabank|blu|rek|rekening|norek|atas nama|transfer|tf)\b|(^|\s)(a\.n\.?|an\.)(?=\s|$)/;
const SUDAH_TF = /\b(sudah|udah|sdh|udh|dah)\s*(transfer|tf)\b|\bbukti\s*(transfer|tf)\b/;
const NOMOR_KONTEKS = /\b(dana|ovo|gopay|shopeepay|hubungi|pribadi)\b|chat ke|wa ke|nomor saya|no saya|nomer saya/;
const FRASA = [
  "transfer ke saya", "ke rekening saya", "rek pribadi", "rekening pribadi", "langsung ke aku", "langsung ke saya",
  "jangan lewat toko", "jangan lewat shopee", "jangan lewat tokopedia", "di luar aplikasi", "diluar aplikasi",
  "bayar ke aku", "bayar ke saya", "transaksi di luar", "cod langsung",
];

/** Nomor HP → 628…; nomor lain → digit saja. */
export const normNomor = (s: string) => {
  const d = s.replace(/\D/g, "");
  return d.startsWith("0") ? `62${d.slice(1)}` : d;
};
const hp = (d: string) => /^(08|628)\d{8,12}$/.test(d);
const potong = (t: string, i: number, n: number) => t.slice(Math.max(0, i - 25), i + n + 25).trim();

export function cekChat(
  text: string,
  o: { dir: "in" | "out"; kontak?: string; rekening: string[]; nomor: string[] },
): Temuan[] {
  const low = text.toLowerCase().replace(/\s+/g, " ");
  const rapat = low.replace(/(\d)[ .-](?=\d)/g, "$1"); // "1234 5678-90" → "1234567890"
  const rek = new Set(o.rekening.map((r) => r.replace(/\D/g, "")).filter(Boolean));
  const resmi = new Set([...o.nomor.map(normNomor), ...(o.kontak ? [normNomor(o.kontak)] : [])].filter(Boolean));
  const out: Temuan[] = [];
  const ada = (jenis: Temuan["jenis"], nilai: string) => out.some((x) => x.jenis === jenis && x.nilai === nilai);

  // Rekening: 8–16 digit + konteks bank/transfer, bukan harga (Rp…), bukan nomor HP, bukan rekening resmi.
  const bank = BANK.test(rapat);
  if (bank && (o.dir === "out" || SUDAH_TF.test(rapat))) {
    for (const m of rapat.matchAll(/(?<!\d)\d{8,16}(?!\d)/g)) {
      const d = m[0];
      const i = m.index ?? 0;
      if (hp(d) || /rp\.?\s*$/.test(rapat.slice(Math.max(0, i - 4), i)) || rek.has(d) || ada("rekening", d)) continue;
      out.push({ jenis: "rekening", cuplikan: potong(rapat, i, d.length), nilai: d });
    }
  }
  if (o.dir === "in") return out; // pelanggan: hanya "sudah transfer ke rekening lain"

  // Nomor pribadi: link wa.me selalu; nomor HP kalau ada konteks e-wallet / "chat ke" / "pribadi".
  for (const m of rapat.matchAll(/(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?phone=)\+?(\d{9,15})/g)) {
    const n = normNomor(m[1]);
    if (!resmi.has(n) && !ada("nomor", n)) out.push({ jenis: "nomor", cuplikan: potong(rapat, m.index ?? 0, m[0].length), nilai: n });
  }
  if (NOMOR_KONTEKS.test(rapat)) {
    for (const m of rapat.matchAll(/(?<!\d)(?:\+?62|0)8\d{7,11}(?!\d)/g)) {
      const n = normNomor(m[0]);
      if (!resmi.has(n) && !ada("nomor", n)) out.push({ jenis: "nomor", cuplikan: potong(rapat, m.index ?? 0, m[0].length), nilai: n });
    }
  }

  for (const f of FRASA) {
    const i = low.indexOf(f);
    if (i >= 0) out.push({ jenis: "frasa", cuplikan: potong(low, i, f.length), nilai: f });
  }
  return out;
}

/** Daftar resmi dari .env: KEAMANAN_REKENING, KEAMANAN_NOMOR (koma). */
export function daftarResmi(env: Record<string, string | undefined> = process.env) {
  const pisah = (s?: string) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  return { rekening: pisah(env.KEAMANAN_REKENING), nomor: pisah(env.KEAMANAN_NOMOR) };
}

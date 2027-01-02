// Parser kode perintah + resolusi jenis konten / kategori / bahasa (spek §3). Murni, diuji di caption.test.ts.
import { DEFAULT_LANGUAGE, type Category, type ContentType, type Language } from "./rules";

type Code = { code: string; kind: "type"; value: ContentType } | { code: string; kind: "lang"; value: Language };

const TYPE_CODES: [ContentType, string[]][] = [
  ["product_video", ["vp", "video produk", "vidio produk", "video product", "vidio product", "vidio produck", "video produck"]],
  ["review_video", ["vr", "video review", "vidio review", "wawancara"]],
  ["product_photo", ["foto instagram", "foto instagam", "foto intagram", "foto inistagram", "foto ig", "foto produk"]],
  ["event", ["video event", "vidio event", "event", "payday", "tanggal kembar"]],
];
const LANG_CODES: [Language, string][] = [
  ["id", "bin"],
  ["en", "bing"],
];
// Frasa terpanjang dicoba dulu ("video event" sebelum "event", "bing" sebelum "bin").
const CODES: Code[] = [
  ...TYPE_CODES.flatMap(([value, cs]) => cs.map((code) => ({ code, kind: "type" as const, value }))),
  ...LANG_CODES.map(([value, code]) => ({ code, kind: "lang" as const, value })),
].sort((a, b) => b.code.length - a.code.length);

// Kode pendek boleh menempel di awal/akhir teks ("Yonex Eclipsion GT vp"); frasa panjang harus satu baris sendiri.
const INLINE = new Set(["vp", "vr", "bin", "bing"]);

const SEP = /^[\s,;|/+`'"“”‘’()[\]:.\-–—]+/;
const WORD = /[\p{L}\p{N}]/u;

/** Kode di AWAL teks `s` (huruf kecil), dengan batas kata sesudahnya. Kembalikan kode + sisa teks. */
function codeAtStart(s: string): { c: Code; rest: string } | null {
  for (const c of CODES) {
    if (!s.startsWith(c.code)) continue;
    const next = s.charAt(c.code.length);
    if (next && WORD.test(next)) continue; // "bingo", "binaural", "events" bukan kode
    return { c, rest: s.slice(c.code.length) };
  }
  return null;
}
/** Kode di AKHIR teks `s` (huruf kecil), dengan batas kata sebelumnya. */
function codeAtEnd(s: string): { c: Code; rest: string } | null {
  for (const c of CODES) {
    if (!s.endsWith(c.code)) continue;
    const prev = s.charAt(s.length - c.code.length - 1);
    if (prev && WORD.test(prev)) continue;
    return { c, rest: s.slice(0, s.length - c.code.length) };
  }
  return null;
}
const trimSep = (s: string) => s.replace(SEP, "").replace(/[\s,;|/+`'"“”‘’()[\]:.\-–—]+$/, "");

/** Baris yang seluruhnya kode ("vp bin", "`foto instagram`") → daftar kode; selain itu null. */
function commandLine(line: string): Code[] | null {
  let s = trimSep(line.toLowerCase());
  if (!s) return null;
  const out: Code[] = [];
  while (s) {
    const m = codeAtStart(s);
    if (!m) return null;
    out.push(m.c);
    s = trimSep(m.rest);
  }
  return out;
}

export type Parsed = { types: ContentType[]; langs: Language[]; codes: string[]; body: string };

/**
 * Ambil kode perintah dari teks bebas: baris yang isinya hanya kode, atau kode yang berdiri sendiri di awal/akhir teks.
 * Kode di tengah kalimat atau sebagai bagian kata (mis. "Bingo", "Binus") tidak dihitung.
 */
export function parseCodes(raw: string): Parsed {
  const found: Code[] = [];
  const lines: string[] = [];
  for (const line of String(raw ?? "").replace(/\r/g, "").split("\n")) {
    const cmd = commandLine(line);
    if (cmd) found.push(...cmd);
    else lines.push(line);
  }
  // Kode di ujung teks (mis. "Yonex Eclipsion GT vp") dan di awal teks ("vp bin Yonex ...").
  const first = lines.findIndex((l) => l.trim());
  let last = -1;
  for (let i = lines.length - 1; i >= 0; i--) if (lines[i].trim()) { last = i; break; }
  if (last >= 0) {
    let line = lines[last].trimEnd();
    for (;;) {
      const low = line.toLowerCase();
      const m = codeAtEnd(low.replace(/[\s,;|`'"”’)\].:]+$/, ""));
      if (!m || !INLINE.has(m.c.code)) break;
      const keep = line.slice(0, m.rest.length);
      if (!keep.trim() || !WORD.test(keep)) break; // seluruh baris = kode: sudah ditangani commandLine
      found.push(m.c);
      line = keep.replace(/[\s,;|/+`'"“‘(\[:\-–—]+$/, "");
    }
    lines[last] = line;
  }
  if (first >= 0) {
    let line = lines[first].trimStart();
    for (;;) {
      const m = codeAtStart(line.toLowerCase().replace(SEP, ""));
      if (!m || !INLINE.has(m.c.code)) break;
      const lead = line.length - line.replace(SEP, "").length;
      const rest = line.slice(lead + m.c.code.length);
      if (!rest.trim() || !/^[\s,;|:\-–—]/.test(rest)) break; // kode harus diikuti pemisah lalu teks lain
      found.push(m.c);
      line = rest.replace(SEP, "");
    }
    lines[first] = line;
  }
  const uniq = <T,>(xs: T[]) => [...new Set(xs)];
  return {
    types: uniq(found.flatMap((c) => (c.kind === "type" ? [c.value] : []))),
    langs: uniq(found.flatMap((c) => (c.kind === "lang" ? [c.value] : []))),
    codes: found.map((c) => c.code),
    body: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim(),
  };
}

const RE_BAG = /\b(tas|bag|bags|backpack|ransel|duffle|duffel|tote|racquet bag|racket bag|tennis bag)\b/i;
const RE_SHOE = /\b(sepatu|shoes?|sneakers?|footwear)\b/i;
const RE_RACKET = /\b(raket|rackets?|racquets?)\b/i;

/** Kategori dari nama/jenis produk (bukan merek). Tas dicek dulu supaya "racquet bag" tidak jadi raket. */
export function detectCategory(text: string): Category | null {
  const s = String(text ?? "");
  if (RE_BAG.test(s)) return "bags";
  if (RE_SHOE.test(s)) return "shoes";
  if (RE_RACKET.test(s)) return "rackets";
  return null;
}

/** Jenis kartu Tirtonic Studio → jenis konten caption. khs/ktl tanpa padanan pasti. */
export const STUDIO_TYPE: Record<string, ContentType> = {
  igf: "product_photo",
  idf: "product_photo",
  ktl: "product_photo",
  vpr: "product_video",
  idc: "product_video",
  vrv: "review_video",
  evt: "event",
  cmp: "event",
};
/** Kategori barang Studio → kategori caption. */
export function studioCategory(cat: string | null | undefined): Category | null {
  if (!cat) return null;
  return cat === "sepatu" ? "shoes" : cat === "tas" ? "bags" : cat === "raket" ? "rackets" : "other";
}

const RE_EVENT = /\b(event|turnamen|tournament|payday|gajian|tanggal kembar|komunitas|community|fun match|coaching clinic|\d{1,2}\.\d{1,2}\s*(sale|promo)?)\b/i;

export type ResolveInput = {
  rawText: string;
  productName?: string;
  contentType?: ContentType; // pilihan eksplisit pengguna
  category?: Category; // pilihan eksplisit pengguna
  language?: Language; // pilihan eksplisit pengguna
  referenceText?: string; // bahan dari kartu (brief, skrip, data barang)
  studioType?: string; // jenis kartu Studio (bawaan, bukan pilihan eksplisit)
  studioCat?: string | null;
};
export type Resolved = {
  contentType: ContentType | null;
  category: Category;
  language: Language;
  body: string;
  codes: string[];
  conflicts: string[];
  needChoice: boolean;
};

const TYPE_NAME: Record<ContentType, string> = { product_photo: "foto produk", product_video: "video produk", review_video: "video review", event: "video event" };

/** Prioritas: pilihan eksplisit → kode → bawaan kartu → tebakan dari isi (spek §3). Bentrok tidak dipilih diam-diam. */
export function resolveInput(i: ResolveInput): Resolved {
  const p = parseCodes(i.rawText);
  const conflicts: string[] = [];
  if (p.types.length > 1) conflicts.push(`Kode jenis konten bertentangan (${p.types.map((t) => TYPE_NAME[t]).join(" dan ")}). Pilih satu.`);
  if (p.langs.length > 1) conflicts.push("Kode bahasa bertentangan (bin dan bing). Pilih satu.");
  if (i.contentType && p.types.length === 1 && p.types[0] !== i.contentType)
    conflicts.push(`Jenis konten yang dipilih (${TYPE_NAME[i.contentType]}) berbeda dengan kode (${TYPE_NAME[p.types[0]]}). Pilih satu.`);
  if (i.language && p.langs.length === 1 && p.langs[0] !== i.language) conflicts.push("Bahasa yang dipilih berbeda dengan kode bin/bing. Pilih satu.");

  const material = [i.productName, p.body, i.referenceText].filter(Boolean).join("\n");
  let contentType: ContentType | null = i.contentType ?? (p.types.length === 1 ? p.types[0] : null) ?? (i.studioType ? STUDIO_TYPE[i.studioType] ?? null : null);
  let needChoice = false;
  if (!contentType) {
    if (!material.trim()) needChoice = true;
    else if (!detectCategory(material) && RE_EVENT.test(material)) contentType = "event";
    else contentType = "product_photo"; // deskripsi produk tanpa kode (atau hanya bin/bing) → foto
  }
  const nameText = i.productName || p.body.split("\n").find((l) => l.trim()) || "";
  const category = i.category ?? studioCategory(i.studioCat) ?? detectCategory(nameText) ?? detectCategory(material.slice(0, 400)) ?? "other";
  const language = i.language ?? (p.langs.length === 1 ? p.langs[0] : null) ?? DEFAULT_LANGUAGE[contentType ?? "product_photo"];
  return { contentType, category, language, body: p.body, codes: p.codes, conflicts, needChoice };
}

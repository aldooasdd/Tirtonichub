// Validator + formatter caption (spek §4–5). AI hanya menulis body kreatif & hashtag; footer dari rules.ts.
import { FOOTER_BASE, FOOTER_LOCATIONS, MAX_CHARS, PHOTO_STATUS, type Category, type ContentType } from "./rules";

export type CaptionCreative = { headline: string; paragraphs: string[]; cta: string; hashtags: string[]; warnings: string[] };

/** Jumlah karakter yang terlihat (grafem: emoji & huruf tebal Unicode = 1). Sama di server dan Studio. */
export function countChars(s: string): number {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => { segment(s: string): Iterable<unknown> } }).Segmenter;
  if (!Seg) return Array.from(s).length;
  return Array.from(new Seg(undefined, { granularity: "grapheme" }).segment(s)).length;
}

const LABEL = /^\s*(headline|caption|body|paragraf|paragraph|cta|hashtags?|judul)\s*[:：]\s*/i;
/** Buang markdown ** / __ dan label "Headline:" dsb. Huruf tebal harus Unicode, bukan Markdown. */
export function cleanText(s: unknown): string {
  return String(s ?? "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/\*\*|__/g, "")
    .split("\n")
    .map((l) => l.replace(LABEL, "").trimEnd())
    .join("\n")
    .trim();
}

// Info toko yang hanya boleh datang dari footer resmi.
const STORE_INFO = /(0851[\s-]?\d{3,4}|0817|CS\s*WhatsApp|Shop\s*Online|𝗦𝗵𝗼𝗽|Open\s*daily|Tokopedia\s*\||📍|Palagan|Manahan|Simpang\s*Lima|Spaylater|Cicilan kartu kredit|Tap link on bio|𝗧𝗮𝗽 𝗹𝗶𝗻𝗸|Trusted and Best Price|𝗧𝗿𝘂𝘀𝘁𝗲𝗱|BNIB|BNWT|𝘼𝙐𝙏𝙃𝙀𝙉𝙏𝙄𝘾|\bAUTHENTIC\b)/i;

/** Rapikan hashtag: satu kata, tanpa duplikat (tak peka kapital), #TIRTONIC paling depan, maks 5. */
export function normalizeHashtags(tags: unknown[]): { tags: string[]; warnings: string[] } {
  const seen = new Set<string>(["#tirtonic"]);
  const out = ["#TIRTONIC"];
  for (const t of tags) {
    const w = "#" + String(t ?? "").replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "");
    if (w.length < 3 || seen.has(w.toLowerCase())) continue;
    seen.add(w.toLowerCase());
    out.push(w);
  }
  const warnings: string[] = [];
  if (out.length < 4) warnings.push(`Hashtag hanya ${out.length}; idealnya 4–5.`);
  if (out.length > 5) warnings.push("Hashtag lebih dari 5; dipakai 5 pertama.");
  return { tags: out.slice(0, 5), warnings };
}

/** Validasi & rapikan keluaran AI. Info toko yang ditulis AI dibuang (footer hanya dari aplikasi). */
export function normalizeCreative(c: Partial<CaptionCreative>): { creative: CaptionCreative; warnings: string[] } {
  const warnings: string[] = [];
  let leak = false;
  const keep = (s: string) => {
    if (!s) return "";
    if (!STORE_INFO.test(s)) return s;
    leak = true;
    const lines = s.split("\n").filter((l) => !STORE_INFO.test(l));
    return lines.join("\n").trim();
  };
  const headline = keep(cleanText(c.headline));
  let paragraphs = (Array.isArray(c.paragraphs) ? c.paragraphs : []).map((p) => keep(cleanText(p))).filter(Boolean);
  if (paragraphs.length > 3) {
    warnings.push("AI menulis lebih dari 3 paragraf; dipakai 3 pertama.");
    paragraphs = paragraphs.slice(0, 3);
  }
  const cta = keep(cleanText(c.cta));
  if (leak) warnings.push("AI menulis info toko/status produk di body; bagian itu dibuang (footer resmi dari aplikasi).");
  if (!headline) warnings.push("Headline kosong.");
  if (!paragraphs.length) warnings.push("Isi caption kosong.");
  const h = normalizeHashtags(Array.isArray(c.hashtags) ? c.hashtags : []);
  warnings.push(...h.warnings);
  const aiWarn = (Array.isArray(c.warnings) ? c.warnings : []).map((w) => cleanText(w)).filter(Boolean).slice(0, 8);
  return { creative: { headline, paragraphs, cta, hashtags: h.tags, warnings: aiWarn }, warnings };
}

// Kondisi yang bertentangan dengan status default BNIB/BNWT/AUTHENTIC (spek §4).
const RE_COND = /\b(bekas|second|seken|preloved|pre-loved|used|no box|tanpa box|tanpa dus|cacat|defect|reject|replika|kw|belum (dikonfirmasi|dicek) (asli|keaslian)|keaslian belum)\b/i;
/** Status foto boleh dipasang bila sumber tidak menyebut kondisi lain. */
export function statusCheck(source: string): { approved: boolean; warning: string | null } {
  return RE_COND.test(source)
    ? { approved: false, warning: "Sumber menyebut kondisi/keaslian lain; status BNIB/BNWT/AUTHENTIC tidak dipasang. Cek sebelum publikasi." }
    : { approved: true, warning: null };
}

export const bodyOf = (c: CaptionCreative) => [c.headline, ...c.paragraphs, c.cta].map((s) => s.trim()).filter(Boolean).join("\n\n");

/** Footer + hashtag untuk satu jenis konten & kategori (spek §4). */
export function tailOf(type: ContentType, category: Category, tags: string[], statusApproved = true): string {
  const photo = type === "product_photo";
  const status = photo && statusApproved ? PHOTO_STATUS[category] : "";
  const base = [status, FOOTER_BASE].filter(Boolean).join("\n");
  return [base, photo ? FOOTER_LOCATIONS : "", [...new Set(tags)].join(" ")].filter(Boolean).join("\n\n");
}

/** Caption akhir: body + 2 baris baru + (status + footer) + (lokasi, foto saja) + hashtag. */
export function composeCaption(c: CaptionCreative, type: ContentType, category: Category, statusApproved = true): string {
  return [bodyOf(c), tailOf(type, category, c.hashtags, statusApproved)].filter(Boolean).join("\n\n");
}

/** Sisa karakter untuk body agar caption (dengan footer utuh) tetap ≤ MAX_CHARS. */
export function bodyBudget(type: ContentType, category: Category, tags: string[], statusApproved = true): number {
  return MAX_CHARS - countChars(tailOf(type, category, tags, statusApproved)) - 2;
}

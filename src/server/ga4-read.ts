import crypto from "node:crypto";

// Baca GA4 Data API (atribusi artikel -> pembelian). Pakai service account (JWT RS256),
// tanpa dependency baru: tanda tangan sendiri + tukar ke access token.
// ponytail: cache memori 10 menit per rentang hari; cukup selama kuota GA4 Data API (quota harian) tak ketat.

const SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

export const ga4ReadSiap = () =>
  !!(process.env.GA4_PROPERTY_ID && process.env.GA4_SA_EMAIL && process.env.GA4_SA_KEY);

const b64url = (b: Buffer | string) =>
  Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

let tok: { at: number; v: string } | null = null;
async function accessToken(): Promise<string> {
  if (tok && Date.now() - tok.at < 50 * 60_000) return tok.v; // token GA4 umur 1 jam
  const email = process.env.GA4_SA_EMAIL!;
  const key = process.env.GA4_SA_KEY!.replace(/\\n/g, "\n"); // PEM, newline bisa ter-escape di .env
  const now = Math.floor(Date.now() / 1000);
  const claim = { iss: email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 };
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const body = b64url(JSON.stringify(claim));
  const sig = b64url(crypto.sign("RSA-SHA256", Buffer.from(`${head}.${body}`), key));
  const jwt = `${head}.${body}.${sig}`;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  if (!res.ok) throw new Error(`GA4 token ${res.status}: ${await res.text()}`);
  const j = (await res.json()) as { access_token: string };
  tok = { at: Date.now(), v: j.access_token };
  return j.access_token;
}

type Row = { dimensionValues: { value: string }[]; metricValues: { value: string }[] };
async function runReport(property: string, report: Record<string, unknown>): Promise<Row[]> {
  const token = await accessToken();
  const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(report),
  });
  if (!res.ok) throw new Error(`GA4 runReport ${res.status}: ${await res.text()}`);
  const j = (await res.json()) as { rows?: Row[] };
  return j.rows ?? [];
}

/** /articles/<slug> dari path (buang query & trailing slash). null bila bukan artikel. */
export function slugArtikel(path: string): string | null {
  const p = path.split("?")[0].replace(/\/+$/, "");
  const m = /^\/articles\/([^/]+)$/.exec(p);
  return m ? m[1] : null;
}

export type BarisArtikel = { slug: string; path: string; views: number; sesi: number; pembelian: number; omzet: number; conv: number };

/** Gabung laporan "dibaca" (pagePath) + "atribusi" (landing page -> purchase) per artikel. */
export function gabung(viewsRows: Row[], landingRows: Row[]): BarisArtikel[] {
  const map = new Map<string, BarisArtikel>();
  const amb = (slug: string, path: string) =>
    map.get(slug) ?? map.set(slug, { slug, path, views: 0, sesi: 0, pembelian: 0, omzet: 0, conv: 0 }).get(slug)!;
  for (const r of viewsRows) {
    const slug = slugArtikel(r.dimensionValues[0]?.value ?? "");
    if (!slug) continue;
    amb(slug, `/articles/${slug}`).views += Number(r.metricValues[0]?.value ?? 0);
  }
  for (const r of landingRows) {
    const slug = slugArtikel(r.dimensionValues[0]?.value ?? "");
    if (!slug) continue;
    const b = amb(slug, `/articles/${slug}`);
    b.sesi += Number(r.metricValues[0]?.value ?? 0);
    b.pembelian += Number(r.metricValues[1]?.value ?? 0);
    b.omzet += Number(r.metricValues[2]?.value ?? 0);
  }
  for (const b of map.values()) b.conv = b.sesi ? b.pembelian / b.sesi : 0;
  return [...map.values()].sort((a, c) => c.omzet - a.omzet || c.views - a.views);
}

let cache: { at: number; hari: number; v: BarisArtikel[] } | null = null;
/** Laporan penjualan per artikel, `hari` terakhir (default 28). */
export async function laporanArtikel(hari = 28): Promise<BarisArtikel[]> {
  if (!ga4ReadSiap()) throw new Error("GA4 baca belum dikonfigurasi (GA4_PROPERTY_ID / GA4_SA_EMAIL / GA4_SA_KEY).");
  if (cache && cache.hari === hari && Date.now() - cache.at < 10 * 60_000) return cache.v;
  const property = process.env.GA4_PROPERTY_ID!;
  const dateRanges = [{ startDate: `${hari}daysAgo`, endDate: "today" }];
  const filterArtikel = { filter: { fieldName: "", stringFilter: { matchType: "BEGINS_WITH", value: "/articles/" } } };
  const [views, landing] = await Promise.all([
    runReport(property, {
      dateRanges,
      dimensions: [{ name: "pagePath" }],
      metrics: [{ name: "screenPageViews" }],
      dimensionFilter: { filter: { ...filterArtikel.filter, fieldName: "pagePath" } },
      limit: 1000,
    }),
    runReport(property, {
      dateRanges,
      dimensions: [{ name: "landingPagePlusQueryString" }],
      metrics: [{ name: "sessions" }, { name: "ecommercePurchases" }, { name: "purchaseRevenue" }],
      dimensionFilter: { filter: { ...filterArtikel.filter, fieldName: "landingPagePlusQueryString" } },
      limit: 1000,
    }),
  ]);
  const v = gabung(views, landing);
  cache = { at: Date.now(), hari, v };
  return v;
}

// ── Insight Artikel (Media): trafik per artikel dari GA4 sebagai riwayat, sebelum/selain pelacak tirtonic.com ──

export type HitungGa4 = { label: string; n: number };
export type DetailGa4 = { slug: string; views: number; users: number; bacaRata: number; sumber: HitungGa4[]; kota: HitungGa4[]; perangkat: HitungGa4[] };

/** Nama asal GA4 (sessionSource) → label yang sama dengan pelacak tirtonic.com. */
export function labelSumberGa4(src: string): string {
  const s = src.toLowerCase().trim();
  if (!s || s === "(direct)" || s === "(not set)") return "Langsung";
  if (s.includes("tirtonic.com")) return "Internal";
  if (s.includes("chatgpt") || s.includes("openai")) return "ChatGPT";
  if (s.includes("perplexity")) return "Perplexity";
  if (s.includes("gemini")) return "Gemini";
  if (s.includes("copilot")) return "Copilot";
  if (s.includes("claude")) return "Claude";
  if (s === "google" || s.includes("google.")) return "Google";
  if (/bing|yahoo|duckduckgo|yandex|ecosia|brave/.test(s)) return "Mesin pencari lain";
  if (s === "ig" || s.includes("instagram")) return "Instagram";
  if (s === "fb" || s.includes("facebook") || s === "meta") return "Facebook";
  if (s === "wa" || s.includes("whatsapp") || s === "wa.me") return "WhatsApp";
  if (s.includes("tiktok")) return "TikTok";
  if (s.includes("youtube") || s === "youtu.be") return "YouTube";
  if (s === "t.co" || s.includes("twitter") || s === "x.com") return "X (Twitter)";
  return s.replace(/^www\./, "").slice(0, 40);
}

const urutGa4 = (m: Map<string, number>, max = 20): HitungGa4[] =>
  [...m].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n).slice(0, max);

/** Gabung laporan GA4 per artikel: utama (views, users, detik engagement), asal, kota, perangkat. */
export function gabungDetail(utama: Row[], sumber: Row[], kota: Row[], alat: Row[]): Map<string, DetailGa4> {
  const out = new Map<string, DetailGa4 & { _dtk: number }>();
  const pecah = new Map<string, { s: Map<string, number>; k: Map<string, number>; p: Map<string, number> }>();
  const amb = (slug: string) => {
    if (!out.has(slug)) { out.set(slug, { slug, views: 0, users: 0, bacaRata: 0, sumber: [], kota: [], perangkat: [], _dtk: 0 }); pecah.set(slug, { s: new Map(), k: new Map(), p: new Map() }); }
    return { d: out.get(slug)!, m: pecah.get(slug)! };
  };
  const num = (r: Row, i: number) => Number(r.metricValues[i]?.value ?? 0);
  for (const r of utama) {
    const slug = slugArtikel(r.dimensionValues[0]?.value ?? "");
    if (!slug) continue;
    const { d } = amb(slug);
    d.views += num(r, 0); d.users += num(r, 1); d._dtk += num(r, 2);
  }
  const isi = (rows: Row[], key: "s" | "k" | "p", label: (v: string) => string) => {
    for (const r of rows) {
      const slug = slugArtikel(r.dimensionValues[0]?.value ?? "");
      if (!slug) continue;
      const { m } = amb(slug);
      const l = label(r.dimensionValues[1]?.value ?? "");
      m[key].set(l, (m[key].get(l) ?? 0) + num(r, 0));
    }
  };
  isi(sumber, "s", labelSumberGa4);
  isi(kota, "k", (v) => (!v || v === "(not set)" ? "Tidak diketahui" : v));
  isi(alat, "p", (v) => ({ mobile: "HP", desktop: "Desktop", tablet: "Tablet" })[v] ?? (v || "Lainnya"));
  const hasil = new Map<string, DetailGa4>();
  for (const [slug, d] of out) {
    const m = pecah.get(slug)!;
    const { _dtk, ...rest } = d;
    hasil.set(slug, { ...rest, bacaRata: d.users ? Math.round(_dtk / d.users) : 0, sumber: urutGa4(m.s), kota: urutGa4(m.k, 30), perangkat: urutGa4(m.p) });
  }
  return hasil;
}

let cacheDetail: { at: number; hari: number; v: Map<string, DetailGa4> } | null = null;
/** Trafik per artikel dari GA4 (`hari` terakhir): views, pengguna, rata-rata detik engagement, asal, kota, perangkat. */
export async function detailArtikelGa4(hari = 30): Promise<Map<string, DetailGa4>> {
  if (!ga4ReadSiap()) throw new Error("GA4 baca belum dikonfigurasi.");
  if (cacheDetail && cacheDetail.hari === hari && Date.now() - cacheDetail.at < 10 * 60_000) return cacheDetail.v;
  const property = process.env.GA4_PROPERTY_ID!;
  const dateRanges = [{ startDate: `${hari}daysAgo`, endDate: "today" }];
  const dimensionFilter = { filter: { fieldName: "pagePath", stringFilter: { matchType: "BEGINS_WITH", value: "/articles/" } } };
  const rep = (dim2: string | null, metrics: string[]) =>
    runReport(property, { dateRanges, dimensions: [{ name: "pagePath" }, ...(dim2 ? [{ name: dim2 }] : [])], metrics: metrics.map((name) => ({ name })), dimensionFilter, limit: 10000 });
  const [utama, sumber, kota, alat] = await Promise.all([
    rep(null, ["screenPageViews", "activeUsers", "userEngagementDuration"]),
    rep("sessionSource", ["screenPageViews"]),
    rep("city", ["screenPageViews"]),
    rep("deviceCategory", ["screenPageViews"]),
  ]);
  const v = gabungDetail(utama, sumber, kota, alat);
  cacheDetail = { at: Date.now(), hari, v };
  return v;
}

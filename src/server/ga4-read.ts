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

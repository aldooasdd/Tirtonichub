// Iklan Tokopedia/TikTok Shop (GMV Max) lewat TikTok API for Business (Marketing API v1.3), baca saja.
// Env: TIKTOK_ADS_APP_ID, TIKTOK_ADS_SECRET (app di business-api.tiktok.com, redirect = APP_URL/api/tiktok-ads/callback).
// Opsional: TIKTOK_ADS_ADVERTISER_ID (default: akun iklan pertama dari izin), TIKTOK_ADS_STORE_ID (default: daftar toko GMV Max / toko Tokopedia tersambung).
// Token TikTok Business tidak kedaluwarsa (sampai izin dicabut) → disimpan di IklanSetting id "tiktok".
import { prisma } from "@/server/db";

const API = "https://business-api.tiktok.com/open_api/v1.3";
const base = () => (process.env.APP_URL || "https://tirtonichub.com").replace(/\/$/, "");
export const tiktokAdsRedirect = () => `${base()}/api/tiktok-ads/callback`;

export function tiktokAdsSiap(): string | null {
  return process.env.TIKTOK_ADS_APP_ID && process.env.TIKTOK_ADS_SECRET ? null : "TIKTOK_ADS_APP_ID / TIKTOK_ADS_SECRET belum diisi di server.";
}

export const tiktokAuthUrl = (state: string) =>
  `https://business-api.tiktok.com/portal/auth?${new URLSearchParams({ app_id: process.env.TIKTOK_ADS_APP_ID ?? "", state, redirect_uri: tiktokAdsRedirect() })}`;

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- respons TikTok Business API
async function api(path: string, token: string | null, o: { query?: Record<string, unknown>; body?: unknown } = {}): Promise<Any> {
  const q = new URLSearchParams(Object.entries(o.query ?? {}).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  const r = await fetch(`${API}${path}${q.size ? `?${q}` : ""}`, {
    method: o.body ? "POST" : "GET",
    headers: { "content-type": "application/json", ...(token ? { "Access-Token": token } : {}) },
    body: o.body ? JSON.stringify(o.body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const j = (await r.json().catch(() => ({}))) as Any;
  if (j.code !== 0) throw new Error(`TikTok ${path}: ${j.message || `HTTP ${r.status}`}`);
  return j.data ?? {};
}

type Auth = { token: string; advertiserIds: string[] };

/** Balikan izin (auth_code) → token jangka panjang + daftar akun iklan. */
export async function simpanKodeTiktok(authCode: string, userId: string): Promise<void> {
  const d = await api("/oauth2/access_token/", null, { body: { app_id: process.env.TIKTOK_ADS_APP_ID, secret: process.env.TIKTOK_ADS_SECRET, auth_code: authCode } });
  if (!d.access_token) throw new Error("TikTok tidak memberi access token.");
  const data: Auth = { token: d.access_token, advertiserIds: (d.advertiser_ids ?? []).map(String) };
  await prisma.iklanSetting.upsert({ where: { id: "tiktok" }, create: { id: "tiktok", data, updatedBy: userId }, update: { data, updatedBy: userId } });
}

async function akun(): Promise<{ token: string; adv: string; store: string }> {
  const s = (await prisma.iklanSetting.findUnique({ where: { id: "tiktok" } }))?.data as Auth | undefined;
  if (!s?.token) throw new Error("BELUM_SAMBUNG");
  const adv = process.env.TIKTOK_ADS_ADVERTISER_ID || s.advertiserIds[0];
  if (!adv) throw new Error("Izin TikTok tidak berisi akun iklan. Sambungkan ulang dan centang akun iklan toko.");
  let store = process.env.TIKTOK_ADS_STORE_ID ?? "";
  if (!store) {
    const l = await api("/gmv_max/store/list/", s.token, { query: { advertiser_id: adv } }).catch(() => null);
    const st = (l?.store_list ?? l?.list ?? [])[0];
    store = String(st?.store_id ?? "") || ((await prisma.marketplaceShop.findFirst({ where: { platform: "TOKOPEDIA" }, orderBy: { connectedAt: "desc" }, select: { shopId: true } }))?.shopId ?? "");
  }
  if (!store) throw new Error("Toko TikTok Shop untuk GMV Max tidak ditemukan. Isi TIKTOK_ADS_STORE_ID di server.");
  return { token: s.token, adv, store };
}

async function laporan(from: string, to: string, dimensions: string[]): Promise<Any[]> {
  const a = await akun();
  const out: Any[] = [];
  for (let page = 1; page <= 10; page++) {
    const d = await api("/gmv_max/report/get/", a.token, {
      query: { advertiser_id: a.adv, store_ids: [a.store], start_date: from, end_date: to, dimensions, metrics: ["cost", "gross_revenue", "orders"], page, page_size: 1000 },
    });
    out.push(...(d.list ?? []));
    if (page >= (d.page_info?.total_page ?? 1)) break;
  }
  return out;
}
const num = (v: unknown) => Math.round(Number(v) || 0);

/** Per hari (WIB, yyyy-mm-dd). */
export async function tiktokHarian(from: string, to: string): Promise<{ date: string; biaya: number; omzet: number; order: number }[]> {
  // TikTok: per hari maksimal 30 hari per permintaan → pecah rentang
  const DAY = 86_400_000;
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  const potong: [string, string][] = [];
  for (let a = Date.parse(from); a <= Date.parse(to); a += 30 * DAY) potong.push([iso(a), iso(Math.min(a + 29 * DAY, Date.parse(to)))]);
  const rows = (await Promise.all(potong.map(([a, b]) => laporan(a, b, ["advertiser_id", "stat_time_day"])))).flat();
  return rows
    .map((r) => ({ date: String(r.dimensions?.stat_time_day ?? "").slice(0, 10), biaya: num(r.metrics?.cost), omzet: num(r.metrics?.gross_revenue), order: num(r.metrics?.orders) }))
    .filter((d) => d.date)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Per kampanye GMV Max. Nama diambil dari /campaign/get/ (gagal → pakai ID). */
export async function tiktokKampanye(from: string, to: string): Promise<{ nama: string; biaya: number; omzet: number; order: number; status?: string }[]> {
  const rows = await laporan(from, to, ["campaign_id"]);
  const ids = rows.map((r) => String(r.dimensions?.campaign_id ?? "")).filter(Boolean);
  const nama = new Map<string, { n: string; s?: string }>();
  if (ids.length) {
    const a = await akun();
    const d = await api("/campaign/get/", a.token, { query: { advertiser_id: a.adv, filtering: { campaign_ids: ids.slice(0, 100) }, page_size: 100 } }).catch(() => null);
    for (const c of d?.list ?? []) nama.set(String(c.campaign_id), { n: c.campaign_name, s: c.operation_status });
  }
  return rows
    .map((r) => {
      const id = String(r.dimensions?.campaign_id ?? "");
      return { nama: nama.get(id)?.n || `Kampanye ${id}`, status: nama.get(id)?.s, biaya: num(r.metrics?.cost), omzet: num(r.metrics?.gross_revenue), order: num(r.metrics?.orders) };
    })
    .filter((k) => k.biaya > 0 || k.omzet > 0);
}

// Laporan Google Ads (baca saja) lewat Google Ads API REST.
// Env: GOOGLE_ADS_DEVELOPER_TOKEN, GOOGLE_ADS_CLIENT_ID, GOOGLE_ADS_CLIENT_SECRET (OAuth client tipe Web,
//      redirect https://tirtonichub.com/api/google-ads/callback), GOOGLE_ADS_CUSTOMER_ID (akun iklan, "123-456-7890"),
//      GOOGLE_ADS_LOGIN_CUSTOMER_ID (opsional, akun Manager/MCC kalau akses lewat MCC), GOOGLE_ADS_API_VERSION (opsional).
// Refresh token disimpan di tabel GoogleAdsAuth lewat tombol "Sambungkan Google".
import { createHash } from "crypto";
import { prisma } from "@/server/db";
import type { Purchase } from "@/lib/ga4";

// ponytail: versi API Google Ads kedaluwarsa ±1 tahun; kalau muncul error versi, set GOOGLE_ADS_API_VERSION ke versi terbaru.
const VER = () => process.env.GOOGLE_ADS_API_VERSION || "v23";
const digits = (s?: string) => (s ?? "").replace(/\D/g, "");
export const googleAdsRedirect = () => `${(process.env.APP_URL || "https://tirtonichub.com").replace(/\/$/, "")}/api/google-ads/callback`;

export function googleAdsSiap(): string | null {
  for (const k of ["GOOGLE_ADS_DEVELOPER_TOKEN", "GOOGLE_ADS_CLIENT_ID", "GOOGLE_ADS_CLIENT_SECRET", "GOOGLE_ADS_CUSTOMER_ID"]) if (!process.env[k]) return `${k} belum diisi di server.`;
  return null;
}

export function googleAuthUrl(state: string): string {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_ADS_CLIENT_ID ?? "",
    redirect_uri: googleAdsRedirect(),
    response_type: "code",
    scope: "https://www.googleapis.com/auth/adwords https://www.googleapis.com/auth/datamanager", // datamanager = upload konversi (Data Manager API)
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function token(body: Record<string, string>): Promise<{ access_token?: string; refresh_token?: string; error_description?: string; error?: string }> {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_ADS_CLIENT_ID ?? "", client_secret: process.env.GOOGLE_ADS_CLIENT_SECRET ?? "", ...body }),
    signal: AbortSignal.timeout(20000),
  });
  return r.json();
}

/** Tukar code OAuth → simpan refresh token. */
export async function simpanKodeGoogle(code: string, userId: string): Promise<void> {
  const j = await token({ grant_type: "authorization_code", code, redirect_uri: googleAdsRedirect() });
  if (!j.refresh_token) throw new Error(j.error_description || j.error || "Google tidak memberi refresh token.");
  await prisma.googleAdsAuth.upsert({ where: { id: "main" }, create: { refreshToken: j.refresh_token, updatedBy: userId }, update: { refreshToken: j.refresh_token, updatedBy: userId } });
}

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- respons Google Ads API
async function api(path: string, body: unknown): Promise<Row> {
  const auth = await prisma.googleAdsAuth.findUnique({ where: { id: "main" } });
  if (!auth) throw new Error("BELUM_SAMBUNG");
  const t = await token({ grant_type: "refresh_token", refresh_token: auth.refreshToken });
  if (!t.access_token) throw new Error(`Login Google kedaluwarsa, sambungkan ulang (${t.error_description || t.error}).`);
  const cid = digits(process.env.GOOGLE_ADS_CUSTOMER_ID);
  const login = digits(process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID);
  const r = await fetch(`https://googleads.googleapis.com/${VER()}/customers/${cid}${path}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${t.access_token}`,
      "developer-token": process.env.GOOGLE_ADS_DEVELOPER_TOKEN ?? "",
      ...(login ? { "login-customer-id": login } : {}),
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
    cache: "no-store",
  });
  const j = (await r.json().catch(() => ({}))) as Row;
  if (!r.ok) {
    const d = j.error?.details?.[0]?.errors?.[0];
    throw new Error(d?.message || j.error?.message || `HTTP ${r.status}`);
  }
  return j;
}
const gaql = async (query: string): Promise<Row[]> => (await api("/googleAds:search", { query })).results ?? [];

// --- Upload konversi "Pembelian" dari server (order web lunas) lewat Data Manager API ---
// (Google Ads API UploadClickConversions ditolak untuk integrasi baru.) Butuh: Data Manager API aktif di project Google Cloud
// OAuth client + login ulang "Sambungkan Google" (scope datamanager). Dedup dengan tag browser: transactionId = invoice.
// Env opsional GOOGLE_ADS_KONVERSI = ID aksi konversi (default "Pembelian" 7921034352).
const sha = (v: string) => createHash("sha256").update(v).digest("hex");

/** Email: huruf kecil; gmail tanpa titik & tanpa +… sebelum @. HP: +62… */
export function identitas(p: Pick<Purchase, "email" | "phone">) {
  const out: ({ emailAddress: string } | { phoneNumber: string })[] = [];
  let e = p.email?.trim().toLowerCase();
  if (e && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) {
    const [u, d] = e.split("@");
    if (d === "gmail.com" || d === "googlemail.com") e = `${u.split("+")[0].replace(/\./g, "")}@${d}`;
    out.push({ emailAddress: sha(e) });
  }
  let ph = (p.phone ?? "").replace(/\D/g, "");
  if (ph.startsWith("0")) ph = "62" + ph.slice(1);
  if (/^628\d{7,12}$/.test(ph)) out.push({ phoneNumber: sha(`+${ph}`) });
  return out;
}

const waktuWib = (iso: string) => new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 19) + "+07:00";

async function aksesToken(): Promise<string> {
  const auth = await prisma.googleAdsAuth.findUnique({ where: { id: "main" } });
  if (!auth) throw new Error("BELUM_SAMBUNG");
  const t = await token({ grant_type: "refresh_token", refresh_token: auth.refreshToken });
  if (!t.access_token) throw new Error(`Login Google kedaluwarsa, sambungkan ulang (${t.error_description || t.error}).`);
  return t.access_token;
}

export async function uploadPembelian(list: Purchase[]): Promise<void> {
  if (googleAdsSiap() || !(await prisma.googleAdsAuth.findUnique({ where: { id: "main" }, select: { id: true } }))) return;
  const baru: Purchase[] = [];
  for (const p of list.filter((x) => Date.now() - Date.parse(x.paidAt) < 60 * 86_400_000 && (x.gclid || identitas(x).length))) {
    try {
      await prisma.pushLog.create({ data: { key: `gdm:${p.sn}` } });
      baru.push(p);
    } catch {} // sudah pernah
  }
  if (!baru.length) return;
  try {
    const cid = digits(process.env.GOOGLE_ADS_CUSTOMER_ID);
    const login = digits(process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID);
    const r = await fetch("https://datamanager.googleapis.com/v1/events:ingest", {
      method: "POST",
      headers: { authorization: `Bearer ${await aksesToken()}`, "content-type": "application/json" },
      body: JSON.stringify({
        destinations: [{
          operatingAccount: { accountType: "GOOGLE_ADS", accountId: cid },
          ...(login ? { loginAccount: { accountType: "GOOGLE_ADS", accountId: login } } : {}),
          productDestinationId: digits(process.env.GOOGLE_ADS_KONVERSI) || "7921034352",
        }],
        encoding: "HEX",
        events: baru.map((p) => {
          const ids = identitas(p);
          return {
            transactionId: p.sn,
            eventTimestamp: waktuWib(p.paidAt),
            eventSource: "WEB",
            conversionValue: p.value,
            currency: "IDR",
            ...(p.gclid ? { adIdentifiers: { gclid: p.gclid } } : {}),
            ...(ids.length ? { userData: { userIdentifiers: ids } } : {}),
          };
        }),
      }),
      signal: AbortSignal.timeout(30000),
      cache: "no-store",
    });
    const j = (await r.json().catch(() => ({}))) as Row;
    if (!r.ok) throw new Error(j.error?.message || `HTTP ${r.status}`);
    if (j.fieldWarnings?.length) console.warn("[google-ads] peringatan:", JSON.stringify(j.fieldWarnings).slice(0, 500));
    console.log("[google-ads] terkirim", baru.length, j.requestId ?? "");
  } catch (e) {
    // ponytail: gagal = satu batch utuh (Data Manager fast-fail) → coba lagi sinkron berikutnya; error permanen akan berulang tiap sinkron, cek log
    await prisma.pushLog.deleteMany({ where: { key: { in: baru.map((p) => `gdm:${p.sn}`) } } });
    console.error("[google-ads] upload", e instanceof Error ? e.message : e);
  }
}

export type GAdsRow = { nama: string; status: string; biaya: number; impresi: number; klik: number; konversi: number; nilai: number };
const row = (r: Row, nama: string, status = ""): GAdsRow => ({
  nama,
  status,
  biaya: Number(r.metrics?.costMicros ?? 0) / 1e6,
  impresi: Number(r.metrics?.impressions ?? 0),
  klik: Number(r.metrics?.clicks ?? 0),
  konversi: Number(r.metrics?.conversions ?? 0),
  nilai: Number(r.metrics?.conversionsValue ?? 0),
});

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Ringkasan akun + per kampanye untuk rentang tanggal (YYYY-MM-DD, zona akun). */
export async function googleAds(from: string, to: string): Promise<{ akun: string; mataUang: string; total: GAdsRow; kampanye: GAdsRow[] }> {
  if (!ISO.test(from) || !ISO.test(to)) throw new Error("Tanggal tidak valid.");
  const m = "metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value";
  const w = `segments.date BETWEEN '${from}' AND '${to}'`;
  const [akun, tot, kamp] = await Promise.all([
    gaql("SELECT customer.descriptive_name, customer.currency_code FROM customer"),
    gaql(`SELECT ${m} FROM customer WHERE ${w}`),
    gaql(`SELECT campaign.name, campaign.status, ${m} FROM campaign WHERE ${w} AND metrics.impressions > 0 ORDER BY metrics.cost_micros DESC LIMIT 100`),
  ]);
  return {
    akun: akun[0]?.customer?.descriptiveName ?? process.env.GOOGLE_ADS_CUSTOMER_ID ?? "",
    mataUang: akun[0]?.customer?.currencyCode ?? "IDR",
    total: row(tot[0] ?? {}, "Total"),
    kampanye: kamp.map((r) => row(r, r.campaign?.name ?? "-", r.campaign?.status ?? "")),
  };
}

/** Per hari (dashboard Iklan). */
export async function googleHarian(from: string, to: string): Promise<{ date: string; biaya: number; omzet: number; order: number }[]> {
  if (!ISO.test(from) || !ISO.test(to)) throw new Error("Tanggal tidak valid.");
  const rows = await gaql(`SELECT segments.date, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM customer WHERE segments.date BETWEEN '${from}' AND '${to}'`);
  return rows.map((r) => ({ date: r.segments?.date, biaya: Number(r.metrics?.costMicros ?? 0) / 1e6, omzet: Number(r.metrics?.conversionsValue ?? 0), order: Number(r.metrics?.conversions ?? 0) }));
}

/** Istilah penelusuran yang memicu iklan (50 termahal). */
export async function googleIstilah(from: string, to: string): Promise<{ teks: string; kampanye: string; biaya: number; klik: number; konversi: number }[]> {
  if (!ISO.test(from) || !ISO.test(to)) throw new Error("Tanggal tidak valid.");
  const rows = await gaql(
    `SELECT search_term_view.search_term, campaign.name, metrics.cost_micros, metrics.clicks, metrics.conversions FROM search_term_view WHERE segments.date BETWEEN '${from}' AND '${to}' AND metrics.cost_micros > 0 ORDER BY metrics.cost_micros DESC LIMIT 50`,
  );
  return rows.map((r) => ({
    teks: r.searchTermView?.searchTerm ?? "",
    kampanye: r.campaign?.name ?? "",
    biaya: Number(r.metrics?.costMicros ?? 0) / 1e6,
    klik: Number(r.metrics?.clicks ?? 0),
    konversi: Number(r.metrics?.conversions ?? 0),
  }));
}

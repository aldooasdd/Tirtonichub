// Dashboard Iklan: tarik data semua platform (baca saja), cache 10 menit per periode.
import { prisma } from "@/server/db";
import { cached } from "@/server/inbox-satu";
import { DEMO, activeShop, fresh } from "@/server/marketplace/sync";
import { shopeeAdsCampaigns, shopeeAdsDaily } from "@/server/marketplace/shopee";
import { metaAds, metaHarian } from "@/server/meta-ads";
import { googleAds, googleAdsSiap, googleHarian, googleIstilah } from "@/server/google-ads";
import { tiktokAdsSiap, tiktokHarian, tiktokKampanye } from "@/server/tiktok-ads";
import { ga4Siap } from "@/server/ga4";
import { openaiAdsSiap, openaiHarian, perKampanye } from "@/server/openai-ads-read";
import { MARGIN_AWAL, type Istilah, type Kamp, type Kanal, type Margin } from "@/lib/iklan";

export type Hari = { date: string; biaya: number; omzet: number; order: number };
export type DataKanal = {
  kanal: Kanal;
  ok: boolean;
  error?: string;
  sambungGoogle?: boolean; // tampilkan tombol Sambungkan Google
  sambungTiktok?: boolean; // tampilkan tombol Sambungkan TikTok
  hari: Hari[]; // periode ini
  lalu: { biaya: number; omzet: number } | null; // periode sebelumnya
  kampanye: Kamp[];
  produk?: { nama: string; biaya: number; omzet: number; order: number }[]; // Shopee: per iklan produk
  link: string;
};

const DAY = 86_400_000;
const wib = (t: number) => new Date(t + 7 * 3600_000).toISOString().slice(0, 10);
const isoShopee = (d: string) => (/^\d{2}-\d{2}-\d{4}$/.test(d) ? d.split("-").reverse().join("-") : d);
const keShopee = (iso: string) => iso.split("-").reverse().join("-");
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Gagal mengambil data.");
const jumlah = (h: Hari[]) => h.reduce((t, d) => ({ biaya: t.biaya + d.biaya, omzet: t.omzet + d.omzet }), { biaya: 0, omzet: 0 });

/** Periode N hari berakhir hari ini (WIB) + periode sebelumnya dengan panjang sama. */
export function periode(n: number, now = Date.now()) {
  return { from: wib(now - (n - 1) * DAY), to: wib(now), prevFrom: wib(now - (2 * n - 1) * DAY), prevTo: wib(now - n * DAY) };
}

async function google(n: number): Promise<DataKanal> {
  const base = { kanal: "google" as const, link: "https://ads.google.com/aw/campaigns", hari: [], lalu: null, kampanye: [] };
  const siap = googleAdsSiap();
  if (siap) return { ...base, ok: false, error: siap };
  const p = periode(n);
  try {
    const [hari, kamp] = await Promise.all([googleHarian(p.prevFrom, p.to), googleAds(p.from, p.to)]);
    return {
      ...base,
      ok: true,
      hari: hari.filter((d) => d.date >= p.from),
      lalu: jumlah(hari.filter((d) => d.date < p.from)),
      kampanye: kamp.kampanye.map((k) => ({ kanal: "google", nama: k.nama, biaya: k.biaya, omzet: k.nilai, order: k.konversi, status: k.status })),
    };
  } catch (e) {
    const m = errMsg(e);
    return { ...base, ok: false, error: m === "BELUM_SAMBUNG" ? "Akun Google belum disambungkan." : m, sambungGoogle: m === "BELUM_SAMBUNG" || /kedaluwarsa/i.test(m) };
  }
}

async function meta(n: number): Promise<DataKanal> {
  const base = { kanal: "meta" as const, link: "https://adsmanager.facebook.com/adsmanager/manage/campaigns", hari: [], lalu: null, kampanye: [] };
  if (!process.env.META_ADS_TOKEN) return { ...base, ok: false, error: "META_ADS_TOKEN belum diisi di server." };
  const p = periode(n);
  try {
    const [hari, kamp] = await Promise.all([metaHarian(p.prevFrom, p.to), metaAds(p.from, p.to)]);
    return {
      ...base,
      ok: true,
      link: kamp.link,
      hari: hari.filter((d) => d.date >= p.from),
      lalu: jumlah(hari.filter((d) => d.date < p.from)),
      kampanye: kamp.kampanye.map((k) => ({ kanal: "meta", nama: k.nama, biaya: k.spend, omzet: k.nilaiBeli, order: k.beli })),
    };
  } catch (e) {
    return { ...base, ok: false, error: errMsg(e) };
  }
}

async function shopee(n: number): Promise<DataKanal> {
  const base = { kanal: "shopee" as const, link: "https://seller.shopee.co.id/portal/marketing/pas/index", hari: [], lalu: null, kampanye: [] };
  const shop = await activeShop("SHOPEE");
  if (!shop || shop.shopId === DEMO) return { ...base, ok: false, error: "Toko Shopee belum tersambung." };
  const p = periode(n);
  try {
    const s = await fresh(shop);
    const [hari, lalu, kamp] = await Promise.all([
      shopeeAdsDaily(s.accessToken, s.shopId, keShopee(p.from), keShopee(p.to)),
      shopeeAdsDaily(s.accessToken, s.shopId, keShopee(p.prevFrom), keShopee(p.prevTo)),
      shopeeAdsCampaigns(s.accessToken, s.shopId, keShopee(p.from), keShopee(p.to)),
    ]);
    const conv = (d: (typeof hari)[number]): Hari => ({ date: isoShopee(d.date), biaya: d.expense, omzet: d.gmv, order: d.order });
    const produk = kamp.filter((k) => k.expense > 0).map((k) => ({ nama: k.name, biaya: k.expense, omzet: k.gmv, order: k.order }));
    return {
      ...base,
      ok: true,
      hari: hari.map(conv).sort((a, b) => a.date.localeCompare(b.date)),
      lalu: jumlah(lalu.map(conv)),
      // ponytail: Shopee per iklan produk = "kampanye" (1 iklan per produk); grup toko/pencarian belum dipisah.
      kampanye: produk.map((k) => ({ kanal: "shopee", ...k })),
      produk,
    };
  } catch (e) {
    return { ...base, ok: false, error: errMsg(e) };
  }
}

async function tokped(n: number): Promise<DataKanal> {
  const base = { kanal: "tokped" as const, link: "https://ads.tiktok.com", hari: [], lalu: null, kampanye: [] };
  const siap = tiktokAdsSiap();
  if (siap) return { ...base, ok: false, error: siap };
  const p = periode(n);
  try {
    const [hari, kamp] = await Promise.all([tiktokHarian(p.prevFrom, p.to), tiktokKampanye(p.from, p.to)]);
    return {
      ...base,
      ok: true,
      hari: hari.filter((d) => d.date >= p.from),
      lalu: jumlah(hari.filter((d) => d.date < p.from)),
      kampanye: kamp.map((k) => ({ kanal: "tokped", ...k })),
    };
  } catch (e) {
    const m = errMsg(e);
    return { ...base, ok: false, error: m === "BELUM_SAMBUNG" ? "Akun TikTok for Business belum disambungkan." : m, sambungTiktok: m === "BELUM_SAMBUNG" || /token|auth/i.test(m) };
  }
}

async function openai(n: number): Promise<DataKanal> {
  const base = { kanal: "openai" as const, link: "https://ads.openai.com/manage/campaigns", hari: [], lalu: null, kampanye: [] };
  const siap = openaiAdsSiap();
  if (siap) return { ...base, ok: false, error: siap };
  const p = periode(n);
  try {
    const { hari, rows } = await openaiHarian(p.prevFrom, p.to);
    return {
      ...base,
      ok: true,
      hari: hari.filter((d) => d.date >= p.from),
      lalu: jumlah(hari.filter((d) => d.date < p.from)),
      kampanye: perKampanye(rows, p.from).map((k) => ({ kanal: "openai", ...k })),
    };
  } catch (e) {
    return { ...base, ok: false, error: errMsg(e) };
  }
}

/** Order tirtonic.com lunas di periode ini + berapa yang sudah terkirim ke GA4 → Google Ads. */
export type DataWeb = { order: number; omzet: number; ga4: number; siap: boolean };

async function web(n: number): Promise<DataWeb> {
  const rows = await prisma.marketplaceOrder.findMany({
    where: { platform: "WEBSITE", orderedAt: { gte: new Date(`${periode(n).from}T00:00:00+07:00`) }, status: { in: ["AWAITING_SHIPMENT", "IN_TRANSIT", "COMPLETED"] } },
    select: { total: true, ga4At: true },
  });
  return { order: rows.length, omzet: rows.reduce((t, r) => t + r.total, 0), ga4: rows.filter((r) => r.ga4At).length, siap: ga4Siap() };
}

export type DataIklan = { n: number; kanal: Record<Kanal, DataKanal>; istilah: Istilah[]; istilahError?: string; web: DataWeb };

/** Semua platform untuk periode n hari (7/30). Cache 10 menit. */
export function ambilIklan(n: number): Promise<DataIklan> {
  return cached(`iklan:${n}`, 10 * 60_000, async () => {
    const p = periode(n);
    const [g, m, s, t, o, ist, w] = await Promise.all([
      google(n),
      meta(n),
      shopee(n),
      tokped(n),
      openai(n),
      googleAdsSiap() ? Promise.resolve({ v: [] as Istilah[], e: undefined }) : googleIstilah(p.from, p.to).then((v) => ({ v, e: undefined }), (e) => ({ v: [] as Istilah[], e: errMsg(e) })),
      web(n),
    ]);
    return { n, kanal: { google: g, meta: m, shopee: s, tokped: t, openai: o }, istilah: ist.v, istilahError: ist.e, web: w };
  });
}

export async function marginIklan(): Promise<Margin> {
  const s = await prisma.iklanSetting.findUnique({ where: { id: "main" } });
  const m = (s?.data as { margin?: Partial<Margin> } | null)?.margin ?? {};
  return { ...MARGIN_AWAL, ...m };
}

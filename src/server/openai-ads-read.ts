// Baca OpenAI Ads (iklan ChatGPT) untuk dashboard Iklan: biaya, penjualan teratribusi, order per hari & per kampanye.
// Env: OPENAI_ADS_API_KEY (Ads Manager → Pengaturan → Umum → Kunci API; BUKAN kunci konversi — itu 403 di sini).
// spend & penjualan dalam satuan mata uang akun (IDR), bukan minor unit.
const API = "https://api.ads.openai.com/v1";

export const openaiAdsSiap = () => (process.env.OPENAI_ADS_API_KEY ? null : "OPENAI_ADS_API_KEY belum diisi di server.");

type Baris = { campaign_id?: string; campaign_name?: string; readable_time?: string; spend?: number | string; conversions?: number | string; order_created_attributed_sales?: number | string };
const num = (v: unknown) => Number(v ?? 0) || 0;

/** Insights per kampanye per hari (from..to inklusif, tanggal WIB). */
async function insights(from: string, to: string): Promise<Baris[]> {
  const out: Baris[] = [];
  let after: string | undefined;
  // ponytail: loop paginasi sampai has_more=false; 2 periode × beberapa kampanye jauh di bawah limit 2.000 baris.
  for (let i = 0; i < 20; i++) {
    const q = new URLSearchParams({ aggregation_level: "campaign", time_granularity: "daily", limit: "2000" });
    q.append("time_ranges[]", JSON.stringify({ type: "date_range", since: from, until: to, timezone: "Asia/Jakarta" }));
    for (const f of ["campaign_id", "campaign_name", "spend", "conversions", "order_created_attributed_sales"]) q.append("fields[]", f);
    if (after) q.set("after", after);
    const r = await fetch(`${API}/ad_account/insights?${q}`, { headers: { authorization: `Bearer ${process.env.OPENAI_ADS_API_KEY}` }, signal: AbortSignal.timeout(30_000), cache: "no-store" });
    const j = (await r.json().catch(() => ({}))) as { data?: Baris[]; has_more?: boolean; last_id?: string; error?: { message?: string } };
    if (!r.ok) throw new Error(j.error?.message || `OpenAI Ads HTTP ${r.status}`);
    out.push(...(j.data ?? []));
    if (!j.has_more || !j.last_id) break;
    after = j.last_id;
  }
  return out;
}

export async function openaiHarian(from: string, to: string) {
  const rows = await insights(from, to);
  const hari = new Map<string, { date: string; biaya: number; omzet: number; order: number }>();
  for (const r of rows) {
    const date = String(r.readable_time ?? "").slice(0, 10);
    const h = hari.get(date) ?? { date, biaya: 0, omzet: 0, order: 0 };
    h.biaya += num(r.spend); h.omzet += num(r.order_created_attributed_sales); h.order += num(r.conversions);
    hari.set(date, h);
  }
  return { hari: [...hari.values()].sort((a, b) => a.date.localeCompare(b.date)), rows };
}

/** Total per kampanye untuk tanggal ≥ from. */
export function perKampanye(rows: Baris[], from: string) {
  const m = new Map<string, { nama: string; biaya: number; omzet: number; order: number }>();
  for (const r of rows) {
    if (String(r.readable_time ?? "").slice(0, 10) < from) continue;
    const id = r.campaign_id ?? r.campaign_name ?? "?";
    const k = m.get(id) ?? { nama: r.campaign_name ?? id, biaya: 0, omzet: 0, order: 0 };
    k.biaya += num(r.spend); k.omzet += num(r.order_created_attributed_sales); k.order += num(r.conversions);
    m.set(id, k);
  }
  return [...m.values()];
}

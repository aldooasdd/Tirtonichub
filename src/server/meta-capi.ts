// Meta Conversions API dari Tirtonichub:
// 1. Chat WA dari iklan Click-to-WhatsApp → objek referral (pesan pertama) disimpan ke ChatReferral.
// 2. Pesanan chat lunas → Purchase (pending → LeadSubmitted). Dari iklan (≤7 hari): dataset WhatsApp (business_messaging + ctwa_clid);
//    selain itu: Pixel Tirtonic Web dengan action_source "chat". event_id = invoice.
// 3. Harian: semua pembeli (web, chat, POS) → Custom Audience "Pelanggan Tirtonic" (usersreplace).
// Env: META_ADS_TOKEN (Pengguna Sistem: Pixel + dataset WA + akun iklan), META_AD_ACCOUNT, META_AUDIENCE_ID + META_PIXEL_ID (opsional).
import { createHash } from "crypto";
import { prisma } from "@/server/db";
import { normPhone } from "@/lib/pos-rules";
import type { WebChatOrder } from "@/server/marketplace/website";

const G = "https://graph.facebook.com/v23.0";
const PIXEL = () => process.env.META_PIXEL_ID || "1144864875001698";
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- payload Meta
export const sha = (v?: string | null) => (v ? createHash("sha256").update(v.trim().toLowerCase()).digest("hex") : undefined);

async function graph(path: string, body?: unknown): Promise<Any> {
  const token = process.env.META_ADS_TOKEN;
  if (!token) throw new Error("META_ADS_TOKEN belum diisi");
  const r = await fetch(`${G}/${path}`, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(60_000),
    cache: "no-store",
  });
  const j = (await r.json().catch(() => ({}))) as Any;
  if (!r.ok) throw new Error(j.error?.error_user_msg || j.error?.message || `HTTP ${r.status}`);
  return j;
}

// --- 1. referral iklan ---

/** Webhook WA: pesan dengan referral (dibuka dari iklan) → ChatReferral. Panggil setelah simpanPesan (thread sudah ada). */
export async function simpanReferral(p: Any) {
  if (p?.object !== "whatsapp_business_account") return;
  for (const e of p.entry ?? [])
    for (const c of e.changes ?? []) {
      const acc = c.value?.metadata?.phone_number_id;
      for (const m of c.value?.messages ?? []) {
        const r = m.referral;
        if (!acc || !r || !m.from) continue;
        const t = await prisma.inboxThread.findUnique({ where: { channel_accountId_contactId: { channel: "WA", accountId: acc, contactId: m.from } }, select: { id: true } });
        await prisma.chatReferral.create({
          data: { threadId: t?.id ?? null, wabaId: String(e.id), accountId: acc, phone: m.from, adId: r.source_id ?? null, ctwaClid: r.ctwa_clid ?? null, headline: r.headline ?? null, sourceUrl: r.source_url ?? null },
        });
      }
    }
}

// --- 2. event pesanan chat ---

const datasetCache = new Map<string, string>();
async function datasetWa(wabaId: string): Promise<string> {
  const c = datasetCache.get(wabaId);
  if (c) return c;
  const g = await graph(`${wabaId}/dataset`);
  const id = g.data?.[0]?.dataset_id ?? g.data?.[0]?.id ?? g.id ?? (await graph(`${wabaId}/dataset`, {})).id; // belum ada → buat
  if (!id) throw new Error("dataset WhatsApp tidak ditemukan");
  datasetCache.set(wabaId, String(id));
  return String(id);
}

async function kunci(key: string) {
  try {
    await prisma.pushLog.create({ data: { key } });
    return true;
  } catch {
    return false;
  }
}

/** Dipanggil chatOrderTick per pesanan. Sekali per pesanan per event (PushLog). Gagal → dicatat log, tidak diulang. */
export async function capiChatOrder(o: WebChatOrder) {
  if (!process.env.META_ADS_TOKEN || o.hubThread?.startsWith("a:")) return; // afiliasi: bukan dari chat Inbox
  const nama = o.paidAt ? "Purchase" : o.status === "PENDING" ? "LeadSubmitted" : null;
  if (!nama) return;
  const threadId = o.hubThread?.startsWith("t:") ? o.hubThread.slice(2) : null;
  const ph = normPhone(o.telepon) || null;
  const sejak = new Date(new Date(o.createdAt).getTime() - 7 * 86_400_000);
  const ref = await prisma.chatReferral.findFirst({
    where: { at: { gte: sejak }, ctwaClid: { not: null }, OR: [...(threadId ? [{ threadId }] : []), ...(ph ? [{ phone: ph }] : [])] },
    orderBy: { at: "desc" },
  });
  if (nama === "LeadSubmitted" && !ref) return; // lead hanya berarti untuk optimasi iklan WA
  if (!(await kunci(`capi:${o.kode}:${nama}`))) return;
  const waktu = Math.floor(new Date(nama === "Purchase" ? o.paidAt! : o.createdAt).getTime() / 1000);
  const custom_data = nama === "Purchase" ? { currency: "IDR", value: o.subtotal, order_id: o.invoice } : undefined;
  try {
    if (ref) {
      const ds = await datasetWa(ref.wabaId);
      await graph(`${ds}/events`, {
        data: [{ event_name: nama, event_time: waktu, event_id: `${o.invoice}:${nama}`, action_source: "business_messaging", messaging_channel: "whatsapp",
          user_data: { whatsapp_business_account_id: ref.wabaId, ctwa_clid: ref.ctwaClid, ph: sha(ph) }, ...(custom_data ? { custom_data } : {}) }],
      });
    } else {
      await graph(`${PIXEL()}/events`, {
        data: [{ event_name: nama, event_time: waktu, event_id: o.invoice, action_source: "chat",
          user_data: { ph: sha(ph), external_id: sha(ph), fn: sha(o.nama.split(/\s+/)[0]), country: sha("id") }, custom_data }],
      });
    }
  } catch (e) {
    console.error("[meta-capi]", o.invoice, nama, e instanceof Error ? e.message : e);
  }
}

// --- 3. Custom Audience harian ---

const AUDIENS = "Pelanggan Tirtonic";
type Pembeli = { phone: string | null; email: string | null; nama: string | null; kota: string | null };

async function audiensId(akun: string): Promise<string> {
  if (process.env.META_AUDIENCE_ID) return process.env.META_AUDIENCE_ID; // audiens dibuat manual (unggah CSV pertama + setujui ketentuan)
  const a = await graph(`${akun}/customaudiences?fields=id,name&limit=500`);
  const ada = (a.data as Any[] | undefined)?.find((x) => x.name === AUDIENS);
  if (ada) return ada.id;
  return (await graph(`${akun}/customaudiences`, { name: AUDIENS, subtype: "CUSTOM", customer_file_source: "USER_PROVIDED_ONLY", description: "Semua pembeli Tirtonic (website, WA, POS), sinkron harian dari Tirtonichub" })).id;
}

export async function sinkronAudiens(): Promise<number> {
  const akun = process.env.META_AD_ACCOUNT;
  if (!akun) throw new Error("META_AD_ACCOUNT belum diisi");
  const { webPembeli } = await import("@/server/marketplace/website");
  const web: Pembeli[] = await webPembeli();
  const pos = await prisma.salesReport.findMany({ where: { approvedAt: { not: null }, phone: { not: null } }, select: { phone: true, customer: true }, distinct: ["phone"] });
  const map = new Map<string, Pembeli>();
  for (const p of web) {
    const k = (p.phone && normPhone(p.phone)) || p.email?.toLowerCase();
    if (k) map.set(k, { ...p, phone: p.phone ? normPhone(p.phone) || null : null });
  }
  for (const s of pos) {
    const ph = normPhone(s.phone!);
    if (ph && !map.has(ph)) map.set(ph, { phone: ph, email: null, nama: s.customer, kota: null });
  }
  const data = [...map.values()].map((p) => [
    sha(p.phone) ?? "",
    sha(p.email) ?? "",
    sha(p.nama?.split(/\s+/)[0]?.replace(/[^\p{L}]/gu, "")) ?? "",
    sha(p.kota?.replace(/^(kota|kabupaten|kab\.?)\s+/i, "").replace(/[^\p{L}]/gu, "")) ?? "",
  ]);
  if (!data.length) return 0;
  const id = await audiensId(akun);
  const session_id = Date.now();
  const N = 10_000;
  for (let i = 0; i < data.length; i += N)
    await graph(`${id}/usersreplace`, {
      session: { session_id, batch_seq: i / N + 1, last_batch_flag: i + N >= data.length, estimated_num_total: data.length },
      payload: { schema: ["PHONE", "EMAIL", "FN", "CT"], data: data.slice(i, i + N) },
    });
  return data.length;
}

/** pushTick: sekali sehari mulai 03.00 WIB. */
export async function audiensTick(now = new Date()) {
  if (!process.env.META_ADS_TOKEN || !process.env.META_AD_ACCOUNT) return;
  const wib = new Date(now.getTime() + 7 * 3_600_000);
  if (wib.getUTCHours() < 3) return;
  if (!(await kunci(`audiens:${wib.toISOString().slice(0, 10)}`))) return;
  try {
    console.log("[meta-audiens] terkirim", await sinkronAudiens());
  } catch (e) {
    console.error("[meta-audiens]", e instanceof Error ? e.message : e); // ponytail: gagal → coba lagi besok
  }
}

// Purchase tirtonic.com → OpenAI Ads Conversions API (iklan ChatGPT), sekali per order (PushLog "oai:<invoice>").
// id = invoice = event_id Pixel di web (order_created) → OpenAI dedup, event pertama yang dipakai.
// Env: OPENAI_ADS_KEY (kunci konversi Ads Manager), OPENAI_ADS_PIXEL (default pixel "Tirtonic Web – OpenAI Pixel").
import { prisma } from "@/server/db";
import type { Purchase } from "@/lib/ga4";
import { MAKS_UMUR, eventOpenai } from "@/lib/openai-ads";

const PIXEL = () => process.env.OPENAI_ADS_PIXEL || "Jumn32ndUPxTg7fyQ8MDpT";
export async function kirimOpenai(list: Purchase[]): Promise<void> {
  const key = process.env.OPENAI_ADS_KEY;
  if (!key) return;
  const baru = list.filter((p) => Date.now() - Date.parse(p.paidAt) < MAKS_UMUR);
  if (!baru.length) return;
  const sudah = new Set((await prisma.pushLog.findMany({ where: { key: { in: baru.map((p) => `oai:${p.sn}`) } }, select: { key: true } })).map((k) => k.key));
  // ponytail: satu request per order — satu event salah bikin seluruh batch gagal; volume web kecil.
  for (const p of baru) {
    if (sudah.has(`oai:${p.sn}`)) continue;
    const res = await fetch(`https://bzr.openai.com/v1/events?pid=${PIXEL()}`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ integration_source: "tirtonichub", events: [eventOpenai(p)] }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      console.error(`[openai-ads] ${p.sn}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
      continue;
    }
    await prisma.pushLog.create({ data: { key: `oai:${p.sn}` } }).catch(() => {});
  }
}

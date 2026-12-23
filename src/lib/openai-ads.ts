// Payload OpenAI Ads Conversions API (iklan ChatGPT) — murni, tanpa DB. Dipakai src/server/openai-ads.ts.
import { createHash } from "crypto";
import { normPhone } from "@/lib/pos-rules";
import type { Purchase } from "@/lib/ga4";

const sha = (v: string) => createHash("sha256").update(v.trim().toLowerCase()).digest("hex");
export const MAKS_UMUR = 7 * 86_400_000 - 3_600_000; // API tolak timestamp > 7 hari; sisakan 1 jam
// ponytail: IDR ×100 (minor unit ISO 4217), sama dengan Pixel web; ganti bersamaan kalau Event Stream menunjukkan 100× kebesaran.
export const oaiAmount = (rp: number) => Math.round(rp * 100);

export function eventOpenai(p: Purchase) {
  const hp = p.phone ? normPhone(p.phone) : null;
  const a = p.oai ?? {};
  return {
    id: p.sn,
    type: "order_created",
    timestamp_ms: Date.parse(p.paidAt),
    action_source: "web",
    source_url: "https://www.tirtonic.com/checkout",
    ...(a.oppref ? { oppref: a.oppref } : {}),
    user: {
      ...(p.email ? { emails_sha256: [sha(p.email)] } : {}),
      ...(hp ? { phone_numbers_sha256: [sha(hp)] } : {}),
      ...(a.obref ? { obref: a.obref } : {}),
      ...(a.ip ? { ip_address: a.ip } : {}),
      ...(a.ua ? { user_agent: a.ua } : {}),
      countries: ["ID"],
    },
    data: {
      type: "contents",
      amount: oaiAmount(p.value),
      currency: "IDR",
      contents: p.items.map((i) => ({ id: i.item_id, name: i.item_name, content_type: "product", quantity: i.quantity, amount: oaiAmount(i.price), currency: "IDR" })),
    },
  };
}


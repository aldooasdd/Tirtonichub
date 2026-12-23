// Purchase tirtonic.com → GA4 Measurement Protocol (dikirim Tirtonichub saat order lunas masuk sinkron).
export type Purchase = {
  sn: string; // invoice = transaction_id
  value: number; // total setelah diskon, tanpa ongkir
  shipping: number;
  paidAt: string;
  clientId: string | null; // cookie _ga; null → id cadangan (tetap tercatat, tanpa atribusi iklan)
  sessionId: string | null;
  gclid?: string | null; // upload konversi Google Ads "Pembelian"
  email?: string | null;
  phone?: string | null;
  oai?: { oppref?: string | null; obref?: string | null; ip?: string | null; ua?: string | null } | null; // OpenAI Ads (iklan ChatGPT)
  items: { item_id: string; item_name: string; price: number; quantity: number }[];
};

export const MP_MAKS_UMUR = 72 * 3600_000; // GA4 MP menolak event > 72 jam

export function payloadGa4(p: Purchase) {
  return {
    client_id: p.clientId ?? `hub.${p.sn}`,
    timestamp_micros: Date.parse(p.paidAt) * 1000,
    events: [
      {
        name: "purchase",
        params: {
          transaction_id: p.sn,
          value: p.value,
          currency: "IDR",
          shipping: p.shipping,
          items: p.items,
          engagement_time_msec: 1,
          ...(p.sessionId ? { session_id: p.sessionId } : {}),
        },
      },
    ],
  };
}

// Cek API Tokopedia (TikTok Shop): coba tiap endpoint data yang belum/baru ditarik, tampilkan berhasil/gagal + contoh isi.
// Dipakai untuk tahu izin (scope) & versi path mana yang aktif sebelum fitur dibangun. Hanya baca.
import { requireMenu } from "@/server/auth/akses";
import { activeShop, DEMO, fresh } from "@/server/marketplace/sync";
import { call } from "@/server/marketplace/tiktok";

export const dynamic = "force-dynamic";

type Cek = { nama: string; path: string; method?: "GET" | "POST"; query?: Record<string, string | number>; body?: unknown };

const hari = (n: number) => new Date(Date.now() - n * 86400_000);
const tgl = (d: Date) => d.toISOString().slice(0, 10);
const det = (d: Date) => Math.floor(d.getTime() / 1000);

function daftar(): Cek[] {
  const dari = hari(30), sampai = hari(0);
  const rentang = { start_date_ge: tgl(dari), end_date_lt: tgl(sampai), currency: "LOCAL" };
  return [
    { nama: "Chat: percakapan", path: "/customer_service/202309/conversations", query: { page_size: 5 } },
    { nama: "Retur/refund", path: "/return_refund/202309/returns/search", method: "POST", query: { page_size: 5 }, body: { create_time_ge: det(dari), create_time_lt: det(sampai) } },
    { nama: "Pembatalan", path: "/return_refund/202309/cancellations/search", method: "POST", query: { page_size: 5 }, body: { create_time_ge: det(dari), create_time_lt: det(sampai) } },
    { nama: "Statistik toko (202509)", path: "/analytics/202509/shop/performance", query: rentang },
    { nama: "Statistik toko (202405)", path: "/analytics/202405/shop/performance", query: rentang },
    { nama: "Performa produk (202509)", path: "/analytics/202509/shop_products/performance", query: { ...rentang, page_size: 5 } },
    { nama: "Performa produk (202405)", path: "/analytics/202405/shop_products/performance", query: { ...rentang, page_size: 5 } },
    { nama: "Promosi/voucher", path: "/promotion/202309/activities/search", method: "POST", query: { page_size: 5 }, body: {} },
    { nama: "Afiliasi: pesanan kreator", path: "/affiliate_seller/202410/orders/search", method: "POST", query: { page_size: 5 }, body: {} },
    { nama: "Ulasan produk", path: "/product/202309/reviews/search", method: "POST", query: { page_size: 5 }, body: {} },
    { nama: "Kesehatan toko", path: "/seller/202309/performance", query: {} },
  ];
}

export default async function CekTokopedia() {
  await requireMenu("rekap", "manage");
  const shop = await activeShop("TOKOPEDIA");
  if (!shop || shop.shopId === DEMO) return <p className="p-6">Toko Tokopedia belum tersambung.</p>;
  const s = await fresh(shop);
  const hasil = await Promise.all(
    daftar().map(async (c) => {
      try {
        const d = await call<unknown>(c.path, { method: c.method, query: c.query, body: c.body, token: s.accessToken, cipher: s.cipher ?? "" });
        return { ...c, ok: true, isi: JSON.stringify(d).slice(0, 400) };
      } catch (e) {
        return { ...c, ok: false, isi: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
  // chat: coba juga baca pesan percakapan pertama (sumber Rekap)
  let chat = "";
  try {
    const d = await call<{ conversations?: { id: string }[] }>("/customer_service/202309/conversations", { query: { page_size: 1 }, token: s.accessToken, cipher: s.cipher ?? "" });
    const id = d.conversations?.[0]?.id;
    chat = id ? JSON.stringify(await call(`/customer_service/202309/conversations/${encodeURIComponent(id)}/messages`, { query: { page_size: 3, sort_order: "DESC", sort_field: "create_time", locale: "id-ID" }, token: s.accessToken, cipher: s.cipher ?? "" })).slice(0, 600) : "tidak ada percakapan";
  } catch (e) {
    chat = e instanceof Error ? e.message : String(e);
  }
  return (
    <div className="space-y-3 p-4">
      <h1 className="text-20 font-semibold">Cek API Tokopedia</h1>
      <table className="w-full text-12">
        <tbody>
          {hasil.map((h) => (
            <tr key={h.path} className="border-b align-top">
              <td className="py-2 pr-3 font-medium">{h.ok ? "✅" : "❌"} {h.nama}<div className="text-muted-foreground">{h.path}</div></td>
              <td className="break-all py-2 font-mono">{h.isi}</td>
            </tr>
          ))}
          <tr className="align-top">
            <td className="py-2 pr-3 font-medium">Chat: isi pesan</td>
            <td className="break-all py-2 font-mono">{chat}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

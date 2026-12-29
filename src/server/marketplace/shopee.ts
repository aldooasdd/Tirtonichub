import type { OrderFinance } from "@/server/marketplace/tiktok";
// Shopee Open Platform v2 — toko Tirtonic sendiri. Env: SHOPEE_PARTNER_ID, SHOPEE_PARTNER_KEY, (SHOPEE_HOST untuk sandbox).
// ponytail: endpoint sesuai dokumen v2 publik; belum dites ke API asli (nunggu app Shopee disetujui).
import { shopeeSign } from "./sign";

const host = () => process.env.SHOPEE_HOST || "https://partner.shopeemobile.com";
const pid = () => process.env.SHOPEE_PARTNER_ID ?? "";
const pkey = () => process.env.SHOPEE_PARTNER_KEY ?? "";
export const shopeeReady = () => !!(pid() && pkey());

const now = () => Math.floor(Date.now() / 1000);
const n = (v: unknown) => Math.round(Number(v) || 0);

type Tok = { accessToken: string; refreshToken: string; expiresAt: Date };

export async function call<T>(path: string, opts: { method?: "GET" | "POST"; query?: Record<string, string | number>; body?: unknown; form?: FormData; token?: string; shopId?: string }): Promise<T> {
  const ts = now();
  const q = new URLSearchParams({ partner_id: pid(), timestamp: String(ts) });
  if (opts.token) {
    q.set("access_token", opts.token);
    q.set("shop_id", opts.shopId ?? "");
  }
  q.set("sign", shopeeSign(pkey(), pid(), path, ts, opts.token ?? "", opts.token ? opts.shopId ?? "" : ""));
  for (const [k, v] of Object.entries(opts.query ?? {})) q.set(k, String(v));
  const res = await fetch(`${host()}${path}?${q}`, {
    method: opts.form ? "POST" : (opts.method ?? "GET"),
    // multipart (upload) → biar fetch yang isi content-type + boundary.
    headers: opts.form ? undefined : { "content-type": "application/json" },
    body: opts.form ?? (opts.body ? JSON.stringify(opts.body) : undefined),
    signal: AbortSignal.timeout(20_000),
  });
  const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string } & T;
  if (!res.ok || j.error) throw new Error(`Shopee ${path}: ${j.error || res.status} ${j.message ?? ""}`.trim());
  return j;
}

/** Panggilan yang balasannya file (mis. label PDF). Error Shopee tetap JSON. */
export async function callFile(path: string, opts: { body: unknown; token: string; shopId: string }): Promise<{ data: ArrayBuffer; type: string }> {
  const ts = now();
  const q = new URLSearchParams({ partner_id: pid(), timestamp: String(ts), access_token: opts.token, shop_id: opts.shopId });
  q.set("sign", shopeeSign(pkey(), pid(), path, ts, opts.token, opts.shopId));
  const res = await fetch(`${host()}${path}?${q}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(opts.body),
    signal: AbortSignal.timeout(30_000),
  });
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || type.includes("json")) {
    const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
    throw new Error(`Shopee ${path}: ${j.error || res.status} ${j.message ?? ""}`.trim());
  }
  return { data: await res.arrayBuffer(), type: type || "application/pdf" };
}

/** Link izin toko (dibuka user sekali). */
export function shopeeAuthUrl(redirect: string): string {
  const path = "/api/v2/shop/auth_partner";
  const ts = now();
  return `${host()}${path}?partner_id=${pid()}&timestamp=${ts}&sign=${shopeeSign(pkey(), pid(), path, ts)}&redirect=${encodeURIComponent(redirect)}`;
}

const toTok = (j: { access_token: string; refresh_token: string; expire_in: number }): Tok => ({
  accessToken: j.access_token,
  refreshToken: j.refresh_token,
  expiresAt: new Date(Date.now() + (j.expire_in - 60) * 1000),
});

export async function shopeeTokenFromCode(code: string, shopId: string): Promise<Tok> {
  const j = await call<{ access_token: string; refresh_token: string; expire_in: number }>("/api/v2/auth/token/get", {
    method: "POST",
    body: { code, shop_id: Number(shopId), partner_id: Number(pid()) },
  });
  return toTok(j);
}

export async function shopeeRefresh(refreshToken: string, shopId: string): Promise<Tok> {
  const j = await call<{ access_token: string; refresh_token: string; expire_in: number }>("/api/v2/auth/access_token/get", {
    method: "POST",
    body: { refresh_token: refreshToken, shop_id: Number(shopId), partner_id: Number(pid()) },
  });
  return toTok(j);
}

export async function shopeeShopName(token: string, shopId: string): Promise<string | null> {
  const j = await call<{ shop_name?: string }>("/api/v2/shop/get_shop_info", { token, shopId }).catch(() => null);
  return j?.shop_name ?? null;
}

export type MpOrder = {
  orderSn: string;
  status: string;
  buyer: string | null;
  items: { name: string; sku: string | null; qty: number; price: number; image?: string | null; id?: string | null }[];
  total: number;
  trackingNo: string | null;
  orderedAt: Date;
  updatedAt: Date;
  // Detail pengiriman (opsional; tidak semua sumber punya).
  recipient?: string | null;
  phone?: string | null;
  address?: string | null;
  courier?: string | null;
  buyerNote?: string | null;
  payment?: string | null;
  packageId?: string | null;
  deliveryOptionId?: string | null;
  shippingType?: string | null;
  salesRef?: string | null; // tirtonic.com: kode ref sales
};

/** Order yang berubah sejak `from` (maks 15 hari per jendela, aturan Shopee). */
export async function shopeeOrders(token: string, shopId: string, from: Date): Promise<MpOrder[]> {
  const sns: string[] = [];
  const end = now();
  for (let start = Math.floor(from.getTime() / 1000); start < end; start += 15 * 86400) {
    let cursor = "";
    do {
      const j = await call<{ response: { order_list: { order_sn: string }[]; more: boolean; next_cursor: string } }>("/api/v2/order/get_order_list", {
        token,
        shopId,
        query: { time_range_field: "update_time", time_from: start, time_to: Math.min(start + 15 * 86400 - 1, end), page_size: 100, cursor },
      });
      sns.push(...j.response.order_list.map((o) => o.order_sn));
      cursor = j.response.more ? j.response.next_cursor : "";
    } while (cursor);
  }
  const out: MpOrder[] = [];
  for (let i = 0; i < sns.length; i += 50) {
    const j = await call<{
      response: {
        order_list: {
          order_sn: string;
          order_status: string;
          buyer_username?: string;
          total_amount?: number;
          create_time: number;
          update_time: number;
          item_list?: {
            item_name: string;
            model_name?: string;
            item_sku?: string;
            model_sku?: string;
            model_quantity_purchased: number;
            model_discounted_price: number;
            image_info?: { image_url?: string };
          }[];
          recipient_address?: { name?: string; phone?: string; full_address?: string };
          message_to_seller?: string;
          shipping_carrier?: string;
          payment_method?: string;
        }[];
      };
    }>("/api/v2/order/get_order_detail", {
      token,
      shopId,
      query: { order_sn_list: sns.slice(i, i + 50).join(","), response_optional_fields: "buyer_username,item_list,total_amount,recipient_address,message_to_seller,shipping_carrier,payment_method" },
    });
    for (const o of j.response.order_list) {
      out.push({
        orderSn: o.order_sn,
        status: o.order_status,
        buyer: o.buyer_username ?? null,
        items: (o.item_list ?? []).map((it) => ({
          name: it.model_name ? `${it.item_name} - ${it.model_name}` : it.item_name,
          sku: it.model_sku || it.item_sku || null,
          qty: it.model_quantity_purchased,
          price: n(it.model_discounted_price),
          image: it.image_info?.image_url ?? null,
        })),
        total: n(o.total_amount),
        trackingNo: null,
        recipient: o.recipient_address?.name || null,
        phone: o.recipient_address?.phone || null,
        address: o.recipient_address?.full_address || null,
        courier: o.shipping_carrier || null,
        buyerNote: o.message_to_seller || null,
        payment: o.payment_method || null,
        orderedAt: new Date(o.create_time * 1000),
        updatedAt: new Date(o.update_time * 1000),
      });
    }
  }
  return out;
}

type Income = Record<string, unknown> & { escrow_amount: number; original_price?: number; buyer_total_amount?: number };
export type ShopeeEscrow = { revenue: number; fee: number; amount: number; finance: OrderFinance };

// Komponen potongan order_income (get_escrow_detail) → label. Sisa selisih masuk "Diskon & penyesuaian lain".
const POTONG: Record<string, string> = {
  commission_fee: "Biaya administrasi",
  service_fee: "Biaya layanan",
  seller_transaction_fee: "Biaya transaksi",
  credit_card_transaction_fee: "Biaya transaksi kartu kredit",
  campaign_fee: "Biaya kampanye",
  order_ams_commission_fee: "Komisi affiliate (AMS)",
  voucher_from_seller: "Voucher toko",
  seller_coin_cash_back: "Cashback koin dari penjual",
  escrow_tax: "Pajak",
  seller_return_refund: "Pengembalian dana",
  reverse_shipping_fee: "Ongkir retur",
};

/** order_income Shopee → penjualan, potongan, uang bersih + rincian per komponen (format sama dengan Tokopedia). */
export function shopeeIncome(inc: Income): ShopeeEscrow {
  const revenue = n(inc.original_price ?? inc.buyer_total_amount);
  const amount = n(inc.escrow_amount);
  const lines: OrderFinance["lines"] = [];
  for (const [key, label] of Object.entries(POTONG)) {
    const v = Math.abs(n(inc[key]));
    if (v) lines.push({ group: "potongan", key, label, amount: -v });
  }
  const ongkir = n(inc.final_shipping_fee); // ongkir yang ditanggung penjual (negatif / 0)
  const sisa = amount - revenue - ongkir - lines.reduce((t, l) => t + l.amount, 0);
  if (sisa) lines.push({ group: "potongan", key: "lain", label: "Diskon & penyesuaian lain", amount: sisa });
  return {
    revenue,
    fee: Math.max(0, revenue - amount),
    amount,
    finance: { revenue, shipping: ongkir, feeTax: amount - revenue - ongkir, settlement: amount, lines, skus: [] },
  };
}

/** Rincian dana cair 1 order: penjualan, potongan, uang bersih. */
export async function shopeeEscrow(token: string, shopId: string, orderSn: string): Promise<ShopeeEscrow> {
  const j = await call<{ response: { order_income: Income } }>("/api/v2/payment/get_escrow_detail", { token, shopId, query: { order_sn: orderSn } });
  return shopeeIncome(j.response.order_income);
}

/** Rincian dana cair banyak order sekaligus (maks 50, disarankan ≤20). */
export async function shopeeEscrowBatch(token: string, shopId: string, orderSns: string[]): Promise<Map<string, ShopeeEscrow>> {
  type R = { escrow_detail?: { order_sn: string; order_income: Income } };
  const j = await call<{ response?: R[] }>("/api/v2/payment/get_escrow_detail_batch", { method: "POST", token, shopId, body: { order_sn_list: orderSns } });
  const out = new Map<string, ShopeeEscrow>();
  for (const r of j.response ?? []) if (r.escrow_detail?.order_income) out.set(r.escrow_detail.order_sn, shopeeIncome(r.escrow_detail.order_income));
  return out;
}

export async function shopeeTracking(token: string, shopId: string, orderSn: string): Promise<string | null> {
  const j = await call<{ response: { tracking_number?: string } }>("/api/v2/logistics/get_tracking_number", { token, shopId, query: { order_sn: orderSn } }).catch(() => null);
  return j?.response.tracking_number || null;
}

export type MpItem = {
  itemId: string;
  modelId: string;
  name: string;
  sku: string | null;
  price: number;
  stock: number;
  warehouseId: string | null;
  productUpdatedAt?: number;
  image?: string | null; // Shopee: foto produk
  active?: boolean; // Shopee: false = UNLIST (tidak tayang)
  variant?: string | null; // Shopee: nama model
  whStock?: { id: string; stock: number }[]; // stok per gudang
};

export async function shopeeItems(token: string, shopId: string): Promise<MpItem[]> {
  // Produk tayang (NORMAL) + tidak tayang (UNLIST); yang dihapus/diblokir dilewati.
  const ids: number[] = [];
  const unlisted = new Set<number>();
  for (const status of ["NORMAL", "UNLIST"]) {
    let offset = 0;
    for (;;) {
      const j = await call<{ response: { item?: { item_id: number }[]; has_next_page: boolean; next_offset: number } }>("/api/v2/product/get_item_list", {
        token,
        shopId,
        query: { offset, page_size: 100, item_status: status },
      });
      for (const i of j.response.item ?? []) {
        ids.push(i.item_id);
        if (status === "UNLIST") unlisted.add(i.item_id);
      }
      if (!j.response.has_next_page) break;
      offset = j.response.next_offset;
    }
  }
  type Stock = { stock_info_v2?: { summary_info?: { total_available_stock?: number }; seller_stock?: { location_id?: string; stock?: number }[] } };
  type Price = { price_info?: { current_price?: number; original_price?: number }[] };
  const out: MpItem[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const j = await call<{ response: { item_list: ({ item_id: number; item_name: string; item_sku?: string; has_model: boolean; image?: { image_url_list?: string[] } } & Stock & Price)[] } }>(
      "/api/v2/product/get_item_base_info",
      { token, shopId, query: { item_id_list: ids.slice(i, i + 50).join(",") } },
    );
    for (const it of j.response.item_list) {
      const image = it.image?.image_url_list?.[0] ?? null;
      const active = !unlisted.has(it.item_id);
      if (!it.has_model) {
        out.push({
          itemId: String(it.item_id),
          modelId: "",
          name: it.item_name,
          sku: it.item_sku || null,
          price: n(it.price_info?.[0]?.original_price ?? it.price_info?.[0]?.current_price),
          stock: n(it.stock_info_v2?.summary_info?.total_available_stock),
          warehouseId: null,
          whStock: locs(it.stock_info_v2),
          image,
          active,
        });
        continue;
      }
      const m = await call<{
        response: {
          model: ({ model_id: number; model_sku?: string; model_name?: string; tier_index?: number[] } & Stock & Price)[];
          tier_variation?: { option_list?: { image?: { image_url?: string } }[] }[];
        };
      }>("/api/v2/product/get_model_list", {
        token,
        shopId,
        query: { item_id: it.item_id },
      });
      // Foto per varian: foto opsi variasi (Shopee hanya izinkan foto di tingkat variasi pertama); tanpa foto → foto produk.
      const tier = m.response.tier_variation ?? [];
      const fotoVarian = (idx?: number[]) => tier.map((t, i) => t.option_list?.[idx?.[i] ?? -1]?.image?.image_url).find(Boolean) ?? image;
      for (const md of m.response.model) {
        out.push({
          itemId: String(it.item_id),
          modelId: String(md.model_id),
          name: md.model_name ? `${it.item_name} - ${md.model_name}` : it.item_name,
          sku: md.model_sku || null,
          price: n(md.price_info?.[0]?.original_price ?? md.price_info?.[0]?.current_price),
          stock: n(md.stock_info_v2?.summary_info?.total_available_stock),
          warehouseId: null,
          whStock: locs(md.stock_info_v2),
          image: fotoVarian(md.tier_index),
          active,
          variant: md.model_name || null,
        });
      }
    }
  }
  return out;
}

export async function shopeeSetStock(token: string, shopId: string, itemId: string, modelId: string, stock: number): Promise<void> {
  await call("/api/v2/product/update_stock", {
    method: "POST",
    token,
    shopId,
    body: { item_id: Number(itemId), stock_list: [{ model_id: Number(modelId || 0), seller_stock: [{ stock }] }] },
  });
}

export async function shopeeSetPrice(token: string, shopId: string, itemId: string, modelId: string, price: number): Promise<void> {
  await call("/api/v2/product/update_price", {
    method: "POST",
    token,
    shopId,
    body: { item_id: Number(itemId), price_list: [{ model_id: Number(modelId || 0), original_price: price }] },
  });
}

// --- Seller chat (butuh izin Chat API dari Shopee) ---
export type MpConv = { id: string; name: string; avatar: string | null; last: string; at: number; unread: number; toId: string };
// system = pesan otomatis/robot/sistem marketplace (bukan ketikan toko maupun pembeli).
export type MpMsg = { id: string; mine: boolean; text: string; image: string | null; at: number; system?: boolean; bot?: boolean; card?: { title: string; body: string } | null; itemId?: string };

/** Shopee campur detik / milidetik / nanodetik → milidetik. */
const toMs = (t: unknown) => {
  const v = Number(t) || 0;
  return v > 1e15 ? Math.floor(v / 1e6) : v > 1e12 ? v : v * 1000;
};

export async function shopeeConversations(token: string, shopId: string): Promise<MpConv[]> {
  const j = await call<{
    response?: {
      conversations?: { conversation_id: string | number; to_id: number; to_name: string; to_avatar?: string; unread_count?: number; latest_message_content?: { text?: string }; latest_message_type?: string; last_message_timestamp?: number }[];
    };
  }>("/api/v2/sellerchat/get_conversation_list", { token, shopId, query: { direction: "older", type: "all", page_size: 30, next_timestamp_nano: `${Date.now()}000000` } }); // "latest" tanpa timestamp = mulai dari chat TERLAMA; "older" dari sekarang = terbaru dulu
  return (j.response?.conversations ?? []).map((c) => ({
    id: String(c.conversation_id),
    name: c.to_name,
    avatar: c.to_avatar || null,
    last: c.latest_message_content?.text ?? (c.latest_message_type ? `[${c.latest_message_type}]` : ""),
    at: toMs(c.last_message_timestamp),
    unread: c.unread_count ?? 0,
    toId: String(c.to_id),
  }));
}

export async function shopeeMessages(token: string, shopId: string, convId: string): Promise<MpMsg[]> {
  const j = await call<{
    response?: { messages?: { message_id: string; from_shop_id?: number; message_type: string; content?: { text?: string; url?: string; item_id?: number | string; order_sn?: string }; created_timestamp: number }[] };
  }>("/api/v2/sellerchat/get_message", { token, shopId, query: { conversation_id: convId, page_size: 50 } });
  return (j.response?.messages ?? [])
    .map((m) => ({
      id: m.message_id,
      mine: String(m.from_shop_id ?? "") === shopId,
      // kartu produk / pesanan: item_id dicocokkan ke Produk Master di Inbox (foto, nama, harga)
      text: m.content?.text ?? (m.message_type === "image" || m.message_type === "item" ? "" : m.message_type === "order" && m.content?.order_sn ? `Pesanan ${m.content.order_sn}` : `[${m.message_type}]`),
      image: m.message_type === "image" ? m.content?.url ?? null : null,
      ...(m.message_type === "item" && m.content?.item_id ? { itemId: String(m.content.item_id), card: { title: "Produk", body: "" } } : {}),
      at: toMs(m.created_timestamp),
    }))
    .sort((a, b) => a.at - b.at);
}

/** Kirim kartu produk (pembeli klik → halaman produk Shopee). */
export async function shopeeSendItem(token: string, shopId: string, toId: string, itemId: string): Promise<void> {
  await call("/api/v2/sellerchat/send_message", { method: "POST", token, shopId, body: { to_id: Number(toId), message_type: "item", content: { item_id: Number(itemId) } } });
}

export async function shopeeSendText(token: string, shopId: string, toId: string, text: string): Promise<void> {
  await call("/api/v2/sellerchat/send_message", { method: "POST", token, shopId, body: { to_id: Number(toId), message_type: "text", content: { text } } });
}

/** Status Pre-Order listing Shopee: itemId → days_to_ship kalau PO, null kalau bukan PO. */
export async function shopeePreOrder(token: string, shopId: string, itemIds: string[]): Promise<Map<string, number | null>> {
  const out = new Map<string, number | null>();
  for (let i = 0; i < itemIds.length; i += 50) {
    const j = await call<{ response?: { item_list?: { item_id: number; pre_order?: { is_pre_order?: boolean; days_to_ship?: number } }[] } }>(
      "/api/v2/product/get_item_base_info",
      { token, shopId, query: { item_id_list: itemIds.slice(i, i + 50).join(",") } },
    );
    for (const it of j.response?.item_list ?? []) out.set(String(it.item_id), it.pre_order?.is_pre_order ? (it.pre_order.days_to_ship ?? 0) : null);
  }
  return out;
}

/** Detail produk Shopee (get_item_base_info + nama kategori) untuk Produk Master. Format sama dengan detail Tokopedia. */
export async function shopeeProductDetails(token: string, shopId: string, itemIds: string[]): Promise<import("./tiktok").MpProductDetail[]> {
  // Nama kategori: sekali per sinkron (bahasa Indonesia), lalu rangkai dari induk ke anak.
  const cat = await call<{ response?: { category_list?: { category_id: number; parent_category_id: number; original_category_name: string; display_category_name?: string }[] } }>(
    "/api/v2/product/get_category",
    { token, shopId, query: { language: "id" } },
  ).catch(() => null);
  const cats = new Map((cat?.response?.category_list ?? []).map((c) => [c.category_id, c]));
  const chain = (id: number) => {
    const out: string[] = [];
    for (let c = cats.get(id); c && out.length < 8; c = cats.get(c.parent_category_id)) out.unshift(c.display_category_name || c.original_category_name);
    return out.join(" › ") || null;
  };

  const STATUS: Record<string, string> = { NORMAL: "ACTIVATE", UNLIST: "SELLER_DEACTIVATED", BANNED: "PLATFORM_DEACTIVATED", REVIEWING: "PENDING" };
  const out: import("./tiktok").MpProductDetail[] = [];
  for (let i = 0; i < itemIds.length; i += 50) {
    const j = await call<{
      response: {
        item_list: {
          item_id: number;
          item_name: string;
          item_status: string;
          category_id: number;
          description?: string;
          description_type?: string;
          description_info?: { extended_description?: { field_list?: { field_type: string; text?: string; image_info?: { image_url?: string } }[] } };
          image?: { image_url_list?: string[] };
          video_info?: { video_url?: string; thumbnail_url?: string }[];
          attribute_list?: { original_attribute_name: string; attribute_value_list?: { original_value_name?: string; value_unit?: string }[] }[];
          weight?: string | number;
          dimension?: { package_length?: number; package_width?: number; package_height?: number };
          condition?: string;
          brand?: { original_brand_name?: string };
          create_time?: number;
          update_time?: number;
        }[];
      };
    }>("/api/v2/product/get_item_base_info", { token, shopId, query: { item_id_list: itemIds.slice(i, i + 50).join(",") } });
    for (const it of j.response.item_list) {
      const ext = it.description_info?.extended_description?.field_list ?? [];
      const description =
        it.description_type === "extended" && ext.length
          ? ext.map((f) => (f.field_type === "image" && f.image_info?.image_url ? `<img src="${f.image_info.image_url}">` : (f.text ?? "").replace(/</g, "&lt;"))).join("\n")
          : it.description || null;
      const dm = it.dimension;
      const brand = it.brand?.original_brand_name;
      out.push({
        productId: String(it.item_id),
        title: it.item_name,
        status: STATUS[it.item_status] ?? it.item_status,
        tokoStatus: null,
        description: description?.replace(/\u0000/g, "") || null,
        category: chain(it.category_id),
        brand: brand && !/^no ?brand$/i.test(brand) ? brand : null,
        images: it.image?.image_url_list ?? [],
        video: it.video_info?.[0]?.video_url ? { url: it.video_info[0].video_url, cover: it.video_info[0].thumbnail_url ?? null } : null,
        attributes: (it.attribute_list ?? [])
          .map((a) => ({ name: a.original_attribute_name, value: (a.attribute_value_list ?? []).map((v) => [v.original_value_name, v.value_unit].filter(Boolean).join(" ")).join(", ") }))
          .filter((a) => a.value),
        weight: it.weight ? `${it.weight} KILOGRAM` : null,
        dimensions: dm?.package_length ? `${dm.package_length}×${dm.package_width}×${dm.package_height} CENTIMETER` : null,
        minOrder: null,
        isCod: null,
        preOwned: it.condition ? it.condition === "USED" : null,
        detailUrl: `https://shopee.co.id/product/${shopId}/${it.item_id}`,
        createdAt: it.create_time ? new Date(it.create_time * 1000) : null,
        updatedAt: it.update_time ? new Date(it.update_time * 1000) : null,
        skus: [],
      });
    }
  }
  return out;
}

// ── Iklan (Shopee Ads) ─────────────────────────────────────────────
// Tanggal Shopee Ads: "DD-MM-YYYY". Angka uang dalam rupiah (float).
export type AdsMetric = { impression: number; clicks: number; expense: number; order: number; gmv: number; itemSold: number };
export type AdsDay = AdsMetric & { date: string };
export type AdsCampaign = AdsMetric & { id: string; name: string; type: string; placement: string };

const f = (v: unknown) => Number(v) || 0;

export async function shopeeAdsBalance(token: string, shopId: string): Promise<number> {
  const j = await call<{ response?: { total_balance?: number } }>("/api/v2/ads/get_total_balance", { token, shopId });
  return f(j.response?.total_balance);
}

/** Performa harian semua iklan CPC (broad = termasuk order tidak langsung). */
export async function shopeeAdsDaily(token: string, shopId: string, start: string, end: string): Promise<AdsDay[]> {
  type D = { date: string; impression: number; clicks: number; expense: number; broad_order: number; broad_gmv: number; broad_item_sold: number };
  const j = await call<{ response?: D[] }>("/api/v2/ads/get_all_cpc_ads_daily_performance", { token, shopId, query: { start_date: start, end_date: end } });
  return (j.response ?? []).map((d) => ({
    date: d.date,
    impression: f(d.impression),
    clicks: f(d.clicks),
    expense: f(d.expense),
    order: f(d.broad_order),
    gmv: f(d.broad_gmv),
    itemSold: f(d.broad_item_sold),
  }));
}

/** Performa per iklan produk (total dalam rentang tanggal). */
export async function shopeeAdsCampaigns(token: string, shopId: string, start: string, end: string): Promise<AdsCampaign[]> {
  const ids: string[] = [];
  for (let offset = 0; offset < 50_000; offset += 5000) {
    const j = await call<{ response?: { has_next_page?: boolean; campaign_list?: { campaign_id: number }[] } }>("/api/v2/ads/get_product_level_campaign_id_list", {
      token,
      shopId,
      query: { ad_type: "all", offset, limit: 5000 },
    });
    ids.push(...(j.response?.campaign_list ?? []).map((c) => String(c.campaign_id)));
    if (!j.response?.has_next_page) break;
  }
  type M = { impression: number; clicks: number; expense: number; broad_order: number; broad_gmv: number };
  type C = { campaign_id: number; ad_type: string; campaign_placement: string; ad_name: string; metrics_list?: M[] };
  const out: AdsCampaign[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const j = await call<{ response?: { campaign_list?: C[] }[] }>("/api/v2/ads/get_product_campaign_daily_performance", {
      token,
      shopId,
      query: { start_date: start, end_date: end, campaign_id_list: ids.slice(i, i + 100).join(",") },
    });
    // response bisa objek {campaign_list} atau array berisi objek itu.
    const resp = j.response as unknown as { campaign_list?: C[] } | { campaign_list?: C[] }[] | undefined;
    for (const c of (Array.isArray(resp) ? resp : resp ? [resp] : []).flatMap((r) => r.campaign_list ?? [])) {
      const ms = c.metrics_list ?? [];
      const sum = (k: keyof M) => ms.reduce((n, m) => n + f(m[k]), 0);
      out.push({
        id: String(c.campaign_id),
        name: c.ad_name || String(c.campaign_id),
        type: c.ad_type,
        placement: c.campaign_placement,
        impression: sum("impression"),
        clicks: sum("clicks"),
        expense: sum("expense"),
        order: sum("broad_order"),
        gmv: sum("broad_gmv"),
        itemSold: 0,
      });
    }
  }
  return out;
}

// ── Stok per gudang (lokasi) ──
export type LocStock = { modelId: string; reserved: number; locations: { id: string; stock: number }[] };
type StockV2 = { summary_info?: { total_reserved_stock?: number }; seller_stock?: { location_id?: string; stock?: number }[] };
const locs = (s?: { seller_stock?: { location_id?: string; stock?: number }[] }) => (s?.seller_stock ?? []).map((x) => ({ id: x.location_id ?? "", stock: n(x.stock) }));

/** Stok penjual per lokasi gudang tiap varian 1 produk. */
export async function shopeeLocationStock(token: string, shopId: string, itemId: string): Promise<LocStock[]> {
  const m = await call<{ response?: { model?: { model_id: number; stock_info_v2?: StockV2 }[] } }>("/api/v2/product/get_model_list", { token, shopId, query: { item_id: itemId } });
  const models = m.response?.model ?? [];
  if (models.length)
    return models.map((x) => ({ modelId: String(x.model_id), reserved: n(x.stock_info_v2?.summary_info?.total_reserved_stock), locations: locs(x.stock_info_v2) }));
  const b = await call<{ response?: { item_list?: { stock_info_v2?: StockV2 }[] } }>("/api/v2/product/get_item_base_info", { token, shopId, query: { item_id_list: itemId } });
  const s = b.response?.item_list?.[0]?.stock_info_v2;
  return [{ modelId: "", reserved: n(s?.summary_info?.total_reserved_stock), locations: locs(s) }];
}

/** Nama gudang per location_id (kosong kalau toko tidak pakai multi-gudang). */
export async function shopeeWarehouseNames(token: string, shopId: string): Promise<Map<string, string>> {
  const j = await call<{ response?: { location_id?: string; warehouse_name?: string }[] }>("/api/v2/shop/get_warehouse_detail", { token, shopId, query: { warehouse_type: 1 } }).catch(() => null);
  return new Map((j?.response ?? []).filter((w) => w.location_id).map((w) => [w.location_id!, w.warehouse_name ?? w.location_id!]));
}

/** Atur stok 1 varian di 1 lokasi gudang (lokasi kosong = toko tanpa multi-gudang). */
export async function shopeeSetLocationStock(token: string, shopId: string, itemId: string, modelId: string, locationId: string, stock: number): Promise<void> {
  await call("/api/v2/product/update_stock", {
    method: "POST",
    token,
    shopId,
    body: { item_id: Number(itemId), stock_list: [{ model_id: Number(modelId || 0), seller_stock: [{ ...(locationId ? { location_id: locationId } : {}), stock }] }] },
  });
}

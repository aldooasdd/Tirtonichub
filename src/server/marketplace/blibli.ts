// Blibli Seller API (seller-api.blibli.com, docs butuh login). Tanpa OAuth: Basic(clientId:clientKey) + Api-Seller-Key.
// ponytail: header Signature belum dibuat — hanya wajib bila seller mengaktifkan "Kata Sandi Khusus" di Seller Center.
import { randomUUID } from "node:crypto";

const BASE = "https://api.blibli.com/v2/proxy";
const store = () => env("BLIBLI_STORE_CODE");
const env = (k: string) => process.env[k] ?? "";
export const blibliReady = () => ["BLIBLI_CLIENT_ID", "BLIBLI_CLIENT_KEY", "BLIBLI_SELLER_KEY", "BLIBLI_STORE_CODE", "BLIBLI_USERNAME"].every((k) => env(k));

export async function blibliFetch<T>(method: string, path: string, body?: unknown, query: Record<string, string> = {}): Promise<T> {
  const q = new URLSearchParams({
    requestId: `tirtonic-${randomUUID()}`, storeCode: env("BLIBLI_STORE_CODE"), username: env("BLIBLI_USERNAME"), storeId: "10001", channelId: "Tirtonic", ...query,
  });
  const res = await fetch(`${BASE}${path}?${q}`, {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${env("BLIBLI_CLIENT_ID")}:${env("BLIBLI_CLIENT_KEY")}`).toString("base64")}`,
      "Api-Seller-Key": env("BLIBLI_SELLER_KEY"),
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let j: { success?: boolean; errorMessage?: string; errorCode?: string } & Record<string, unknown> = {};
  try { j = JSON.parse(text); } catch { /* bukan JSON */ }
  if (!res.ok || j.success === false) throw new Error(`Blibli ${res.status}: ${j.errorMessage || j.errorCode || text.slice(0, 200)}`);
  return j as T;
}

/** Cek koneksi (read-only): jumlah produk aktif. */
export async function blibliCek() {
  const r = await blibliFetch<{ paging?: { totalRecord?: number } }>("POST", "/seller/v1/products/filter", { filter: {}, paging: { page: 0, size: 1 } });
  return r.paging?.totalRecord ?? 0;
}

// --- Produk & stok ---
type Hal<T> = { content?: T[]; paging?: { totalPage?: number } };
type ProdukB = { product: { sku: string; name: string; state?: string } };
type VarianB = {
  product: { sku: string };
  variant: { blibliSku: string; sellerSku?: string | null; name: string };
  pickupPoint: { code: string };
  price?: { regular?: number; sale?: number };
  stock?: { seller?: { available?: number } };
  flags?: { buyable?: boolean; archived?: boolean; suspended?: boolean };
};

/** Semua varian × pickup point. itemId = SKU produk Blibli, modelId = "<blibliSku>|<pickupPoint>", warehouseId = pickup point. */
export async function blibliItems() {
  const produk = new Map<string, string>();
  for (const state of [undefined, "OOS"]) {
    for (let page = 0; page < 40; page++) {
      const r = await blibliFetch<Hal<ProdukB>>("POST", "/seller/v1/products/filter", { filter: state ? { state } : {}, paging: { page, size: 50 } });
      for (const c of r.content ?? []) produk.set(c.product.sku, c.product.name);
      if (page + 1 >= (r.paging?.totalPage ?? 0)) break;
    }
  }
  const out: { itemId: string; modelId: string; name: string; sku: string | null; price: number; stock: number; warehouseId: string; variant: string | null; active: boolean }[] = [];
  for (const [psku, pname] of produk) {
    for (let page = 0; page < 10; page++) {
      const r = await blibliFetch<Hal<VarianB>>("POST", `/seller/v1/products/${encodeURIComponent(psku)}/variants/filter`, { filter: {}, paging: { page, size: 50 } });
      for (const v of r.content ?? [])
        out.push({
          itemId: psku,
          modelId: `${v.variant.blibliSku}|${v.pickupPoint.code}`,
          name: pname,
          sku: v.variant.sellerSku?.trim() || null,
          price: Math.round(v.price?.sale || v.price?.regular || 0),
          stock: v.stock?.seller?.available ?? 0,
          warehouseId: v.pickupPoint.code,
          variant: v.variant.name && v.variant.name !== pname ? v.variant.name : null,
          active: !!v.flags?.buyable && !v.flags?.archived && !v.flags?.suspended,
        });
      if (page + 1 >= (r.paging?.totalPage ?? 0)) break;
    }
  }
  return out;
}

/** Stok pasti 1 varian di 1 pickup point. modelId = "<blibliSku>|<pickupPoint>". */
export async function blibliSetStock(modelId: string, stock: number) {
  const [sku, pp] = modelId.split("|");
  await blibliFetch("PUT", `/seller/v1/products/${encodeURIComponent(sku)}/stock`, { availableStock: Math.max(0, stock) }, pp ? { pickupPointCode: pp } : {});
}

// --- Pesanan ---
type PaketB = {
  packageId?: string;
  orderItems: {
    order: { id: string; itemId: string; itemStatus: string; quantity: number; customerFullName?: string; date: number; statusFPUpdatedTimestamp?: number };
    product: { blibliSku: string; sellerSku?: string | null; itemName: string; finalPrice?: number; price?: number };
    logistic?: { awbNumber?: string | null; productName?: string | null; shippingInstruction?: string | null };
    flag?: { packageCreated?: boolean };
  }[];
};
// Status item Blibli → status umum Hub (tab Kelola Pesanan).
const STATUS: Record<string, string> = { C: "AWAITING_SHIPMENT", FP: "AWAITING_SHIPMENT", PC: "PROCESSED", PU: "PROCESSED", BP: "PROCESSED", PF: "PROCESSED", CX: "IN_TRANSIT", CR: "IN_CANCEL", D: "COMPLETED", RTS: "COMPLETED", DF: "CANCELLED", X: "CANCELLED", OOS: "CANCELLED" };
export const statusBlibli = (s: string) => STATUS[s.toUpperCase()] ?? s;

/** Pesanan sejak `from` (dikelompokkan per nomor order). ponytail: maks 6 halaman × 50 paket per sinkron (limit 100 req/30 menit). */
export async function blibliOrders(from: Date) {
  const per = new Map<string, (PaketB["orderItems"][number] & { pkg?: string })[]>();
  for (let page = 0; page < 6; page++) {
    const r = await blibliFetch<Hal<PaketB>>("POST", "/seller/v1/orders/packages/filter", { filter: {}, sorting: { by: "statusFPUpdatedTimestamp", direction: "DESC" }, paging: { page, size: 50 } });
    let lama = false;
    for (const p of r.content ?? [])
      for (const oi of p.orderItems ?? []) {
        if (oi.order.date < from.getTime()) { lama = true; continue; }
        (per.get(oi.order.id) ?? per.set(oi.order.id, []).get(oi.order.id)!).push({ ...oi, pkg: p.packageId && oi.flag?.packageCreated !== false ? String(p.packageId) : undefined });
      }
    if (lama || page + 1 >= (r.paging?.totalPage ?? 0)) break;
  }
  return [...per].map(([id, ois]) => {
    const st = ois.map((x) => statusBlibli(x.order.itemStatus));
    // Satu order bisa beberapa item: batal hanya bila semua batal; selain itu status item pertama yang belum batal.
    let status = st.every((s) => s === "CANCELLED") ? "CANCELLED" : st.find((s) => s !== "CANCELLED")!;
    // Paket sudah dibuat tapi item masih FP → anggap "Diproses" (label siap diambil).
    if (status === "AWAITING_SHIPMENT" && ois.some((x) => x.pkg)) status = "PROCESSED";
    const o = ois[0];
    return {
      orderSn: id,
      status,
      buyer: o.order.customerFullName ?? null,
      // id = nomor order item Blibli (detail pesanan & buat paket pakai ini)
      items: ois.map((x) => ({ name: x.product.itemName, sku: x.product.sellerSku?.trim() || null, qty: x.order.quantity, price: Math.round(x.product.finalPrice ?? x.product.price ?? 0), id: String(x.order.itemId) })),
      packageId: ois.find((x) => x.pkg)?.pkg ?? null,
      total: ois.reduce((n, x) => n + Math.round(x.product.finalPrice ?? x.product.price ?? 0) * x.order.quantity, 0),
      trackingNo: o.logistic?.awbNumber || null,
      recipient: o.order.customerFullName ?? null,
      phone: null,
      address: null,
      courier: o.logistic?.productName || null,
      buyerNote: o.logistic?.shippingInstruction || null,
      orderedAt: new Date(o.order.date),
      updatedAt: new Date(Math.max(...ois.map((x) => x.order.statusFPUpdatedTimestamp ?? x.order.date))),
    };
  });
}

/** Detail 1 order item: penerima, alamat, kurir, resi. */
export async function blibliDetail(orderItemId: string) {
  type D = {
    content?: {
      packageId?: string | number;
      recipient?: { name?: string; phoneNumber?: string; streetAddress?: string; subdistrict?: string; district?: string; city?: string; state?: string; zipCode?: string };
      shipment?: { airwayBill?: { number?: string }; logistic?: { product?: { name?: string }; option?: { name?: string } } };
      product?: { notes?: string };
    };
  };
  const c = (await blibliFetch<D>("GET", `/seller/v1/orders/items/${encodeURIComponent(orderItemId)}`)).content ?? {};
  const r = c.recipient ?? {};
  return {
    recipient: r.name || null,
    phone: r.phoneNumber || null,
    address: [r.streetAddress, r.subdistrict, r.district, r.city, r.zipCode].filter(Boolean).join(", ") || null,
    courier: [c.shipment?.logistic?.product?.name, c.shipment?.logistic?.option?.name].filter(Boolean).join(" ") || null,
    trackingNo: c.shipment?.airwayBill?.number || null,
    packageId: c.packageId != null ? String(c.packageId) : null,
    buyerNote: c.product?.notes || null,
  };
}

/** Atur kirim: order item yang boleh digabung (Combine Shipping) → 1 paket. Kembalikan packageId. */
export async function blibliBuatPaket(orderItemIds: string[]): Promise<string> {
  type G = { value?: { combineShipping?: { orderItemNo: string }[] } };
  const g = await blibliFetch<G>("GET", "/mta/api/businesspartner/v1/order/getCombineShipping", undefined, { businessPartnerCode: store(), orderItemNo: orderItemIds[0] });
  const ids = [...new Set([...orderItemIds, ...(g.value?.combineShipping ?? []).map((x) => String(x.orderItemNo))])];
  const r = await blibliFetch<{ value?: { packageId?: string | number } }>("POST", "/mta/api/businesspartner/v1/order/createPackage", { orderItemIds: ids }, { businessPartnerCode: store() });
  if (r.value?.packageId == null) throw new Error("Blibli tidak mengembalikan packageId");
  return String(r.value.packageId);
}

/** Label pengiriman (PDF) 1 paket. */
export async function blibliLabel(packageId: string): Promise<ArrayBuffer> {
  const r = await blibliFetch<{ content?: { shippingLabel?: string } }>("GET", `/seller/v1/orders/${encodeURIComponent(packageId)}/shippingLabel`);
  if (!r.content?.shippingLabel) throw new Error("label belum tersedia");
  const b = Buffer.from(r.content.shippingLabel, "base64");
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}

/** Harga 1 varian di 1 pickup point. ponytail: harga normal = harga jual (coret hilang); buyable dipertahankan. */
export async function blibliSetPrice(modelId: string, price: number, buyable: boolean) {
  const [sku, pp] = modelId.split("|");
  await blibliFetch("PUT", `/seller/v1/products/${encodeURIComponent(sku)}`, { buyable, price: { regular: price, sale: price } }, pp ? { pickupPointCode: pp } : {});
}

/** Chat Blibli: One-Time Token iframe (berlaku 1 menit, sesi 8 jam; limit 10/jam/toko). API Blibli tidak punya baca/kirim chat. */
export async function blibliChatUrl(): Promise<string> {
  const r = await blibliFetch<{ content?: { token?: string } }>("POST", "/seller/v1/chats/tokens");
  if (!r.content?.token) throw new Error("Blibli tidak memberi token chat");
  return `https://seller.blibli.com/conversations?authToken=${encodeURIComponent(r.content.token)}&mode=iframe`;
}

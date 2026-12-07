"use server";

import { requireMenu } from "@/server/auth/akses";
import { cekKeamanan } from "@/server/keamanan-chat";
import { lupa } from "@/server/inbox-satu";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import { DEMO, PLATFORMS, activeShop, isPlatform, mustShop, type Marketplace as Platform } from "@/server/marketplace/sync";
import * as shopee from "@/server/marketplace/shopee";
import * as tiktok from "@/server/marketplace/tiktok";
import type { MpConv, MpMsg } from "@/server/marketplace/shopee";

export type ChatConv = MpConv & { platform: Platform };
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Gagal.");

/** Daftar chat semua toko tersambung, terbaru di atas. Error per toko dikembalikan, tidak menggagalkan yang lain. */
export async function listChats(): Promise<{ convs: ChatConv[]; errors: string[] }> {
  await requireMenu("inbox");
  const convs: ChatConv[] = [];
  const errors: string[] = [];
  for (const p of PLATFORMS) {
    const s = await activeShop(p);
    if (!s || s.shopId === DEMO) continue;
    try {
      const shop = await mustShop(p);
      const list = p === "SHOPEE" ? await shopee.shopeeConversations(shop.accessToken, shop.shopId) : await tiktok.tiktokConversations(shop.accessToken, shop.cipher ?? "");
      convs.push(...list.map((c) => ({ ...c, platform: p })));
    } catch (e) {
      errors.push(errMsg(e));
    }
  }
  convs.sort((a, b) => b.at - a.at);
  return { convs, errors };
}

export async function chatMessages(platform: string, convId: string): Promise<{ ok: boolean; messages?: MpMsg[]; message?: string }> {
  await requireMenu("inbox");
  if (!isPlatform(platform) || !convId) return { ok: false, message: "Chat tidak dikenal." };
  try {
    const shop = await mustShop(platform);
    const messages =
      platform === "SHOPEE" ? await shopee.shopeeMessages(shop.accessToken, shop.shopId, convId) : await tiktok.tiktokMessages(shop.accessToken, shop.cipher ?? "", convId);
    return { ok: true, messages };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function sendChat(platform: string, convId: string, toId: string, text: string): Promise<{ ok: boolean; message?: string }> {
  const ctx = await requireMenu("inbox");
  const body = text.trim().slice(0, 1000);
  if (!isPlatform(platform) || !convId || !body) return { ok: false, message: "Pesan kosong." };
  try {
    const shop = await mustShop(platform);
    if (platform === "SHOPEE") await shopee.shopeeSendText(shop.accessToken, shop.shopId, toId, body);
    else await tiktok.tiktokSendText(shop.accessToken, shop.cipher ?? "", convId, body);
    const { ip } = await clientMeta();
    await logActivity({ ...ctx, ip }, { action: "marketplace_chat_send", entity: "MarketplaceChat", entityId: `${platform}:${convId}` });
    await cekKeamanan({ channel: platform, threadKey: `${platform}:${convId}`, dir: "out", kontak: toId || convId, text: body, userId: ctx.userId });
    lupa("mp:");
    return { ok: true };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

// --- Kirim kartu & gambar (Tokopedia/TikTok) ---

async function ttShop() {
  const shop = await mustShop("TOKOPEDIA");
  return { token: shop.accessToken, cipher: shop.cipher ?? "" };
}

/** Kirim kartu produk / pesanan ke pembeli Tokopedia. */
export async function sendChatCard(platform: string, convId: string, kind: "PRODUCT_CARD" | "ORDER_CARD", id: string): Promise<{ ok: boolean; message?: string }> {
  const ctx = await requireMenu("inbox");
  if (platform !== "TOKOPEDIA") return { ok: false, message: "Kartu hanya untuk Tokopedia." };
  if (!convId || !/^\d+$/.test(id)) return { ok: false, message: "Data kartu tidak valid." };
  try {
    const { token, cipher } = await ttShop();
    await tiktok.tiktokSend(token, cipher, convId, kind, kind === "PRODUCT_CARD" ? { product_id: id } : { order_id: id });
    const { ip } = await clientMeta();
    await logActivity({ ...ctx, ip }, { action: "marketplace_chat_card", entity: "MarketplaceChat", entityId: `${platform}:${convId}`, after: { kind, id } });
    lupa("mp:");
    return { ok: true };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

/** Upload & kirim gambar (jpg/png/webp/gif, maks 10MB) ke pembeli Tokopedia. */
export async function sendChatImage(fd: FormData): Promise<{ ok: boolean; message?: string }> {
  const ctx = await requireMenu("inbox");
  const platform = String(fd.get("platform") ?? "");
  const convId = String(fd.get("convId") ?? "");
  const file = fd.get("file");
  if (platform !== "TOKOPEDIA") return { ok: false, message: "Kirim gambar baru tersedia untuk Tokopedia." };
  if (!convId || !(file instanceof File)) return { ok: false, message: "Pilih gambar dulu." };
  if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) return { ok: false, message: "Format gambar harus JPG, PNG, WEBP, atau GIF." };
  if (file.size > 10 * 1024 * 1024) return { ok: false, message: "Gambar maksimal 10MB." };
  try {
    const { token, cipher } = await ttShop();
    const img = await tiktok.tiktokUploadChatImage(token, cipher, file, file.name || "gambar.jpg");
    await tiktok.tiktokSend(token, cipher, convId, "IMAGE", { url: img.url, width: img.width, height: img.height });
    const { ip } = await clientMeta();
    await logActivity({ ...ctx, ip }, { action: "marketplace_chat_image", entity: "MarketplaceChat", entityId: `${platform}:${convId}` });
    lupa("mp:");
    return { ok: true };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

// Rekam chat Shopee/Tokopedia ke MpChatPesan supaya Rekap Order Specialist bisa hitung jumlah chat & waktu balas per bulan.
// API chat marketplace hanya memberi percakapan terbaru → dicatat terus tiap 10 menit (riwayat sebelum fitur aktif tidak ada).
// Tidak menandai chat sudah dibaca (beda dengan Inbox).
import { prisma } from "@/server/db";
import { DEMO, activeShop, fresh } from "./sync";
import { shopeeConversations, shopeeMessages, type MpMsg } from "./shopee";
import { tiktokConversations, tiktokMessages } from "./tiktok";

let last = 0;
const terakhir = new Map<string, number>(); // convId → waktu pesan terakhir yang sudah direkam

async function simpan(platform: "SHOPEE" | "TOKOPEDIA", convId: string, buyer: string, msgs: MpMsg[]) {
  if (!msgs.length) return;
  await prisma.mpChatPesan.createMany({
    data: msgs.map((m) => ({ id: `${platform}:${m.id}`, platform, convId, buyer, mine: m.mine && !m.system, system: !!m.system || !!m.bot, text: (m.card?.title || m.text || "").slice(0, 600) || null, itemId: m.itemId ?? null, at: new Date(m.at) })),
    skipDuplicates: true,
  });
}

export async function rekamChatMp(now = new Date()) {
  if (now.getTime() - last < 10 * 60_000) return;
  last = now.getTime();
  for (const platform of ["SHOPEE", "TOKOPEDIA"] as const) {
    try {
      const shop = await activeShop(platform);
      if (!shop || shop.shopId === DEMO) continue;
      const s = await fresh(shop);
      const convs = platform === "SHOPEE" ? await shopeeConversations(s.accessToken, s.shopId) : await tiktokConversations(s.accessToken, s.cipher ?? "");
      for (const c of convs) {
        const key = `${platform}:${c.id}`;
        if (c.at && c.at <= (terakhir.get(key) ?? 0)) continue; // tidak ada pesan baru
        const msgs =
          platform === "SHOPEE"
            ? await shopeeMessages(s.accessToken, s.shopId, c.id)
            : await tiktokMessages(s.accessToken, s.cipher ?? "", c.id, { baca: false, n: 10 }); // ponytail: maks 10 per halaman di API TikTok; dicek tiap 10 mnt jadi cukup, page_token kalau chat ramai terpotong
        await simpan(platform, c.id, c.name, msgs);
        terakhir.set(key, c.at);
      }
    } catch (e) {
      console.error("[rekam-chat]", platform, e instanceof Error ? e.message : e);
    }
  }
}

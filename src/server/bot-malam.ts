import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "@/server/db";
import { cariProduk } from "@/server/inbox-satu";
import { kirimKeThread } from "@/server/inbox-kirim";
import { jamBot } from "@/lib/bot-jam";

// Bot malam: membalas chat WA / IG / Messenger di Inbox saat Order Specialist tidak jaga (default 21.00–09.00 WIB).
// Gaya bahasa & info toko dipelajari dari riwayat chat admin (latihBot), disimpan di AkSetting.
// ponytail: Shopee/Tokopedia belum (isi chat marketplace tidak disimpan di Hub); tambah kalau WA/IG sudah terbukti.

export const BOT_ID = "bot"; // InboxMessage.userId untuk balasan bot
const MODEL = "claude-sonnet-5-5";
const MODEL_LATIH = "claude-opus-5-5";
const KANAL = ["WA", "IG", "FB"];
const MAKS_PER_CHAT = 15; // balasan bot per chat per 12 jam, lebih dari itu → serahkan ke OS

export type AturBot = { aktif: boolean; mulai: string; selesai: string; gaya: string; info: string; contoh: string; dilatih?: string; jumlahChat?: number };
const AWAL: AturBot = { aktif: false, mulai: "21:00", selesai: "09:00", gaya: "", info: "", contoh: "" };

export async function aturBot(): Promise<AturBot> {
  const s = await prisma.akSetting.findUnique({ where: { key: "bot:malam" } });
  return { ...AWAL, ...(s ? (JSON.parse(s.value) as Partial<AturBot>) : {}) };
}
export async function simpanAturBot(a: Partial<AturBot>) {
  const value = JSON.stringify({ ...(await aturBot()), ...a });
  await prisma.akSetting.upsert({ where: { key: "bot:malam" }, create: { key: "bot:malam", value }, update: { value } });
}

const samar = (t: string) => t.replace(/\+?\d[\d\s-]{7,}\d/g, "08xx").replace(/\S+@\S+\.\w+/g, "email@x");

// ===== Latih dari riwayat chat =====

const SKEMA_LATIH = {
  type: "object",
  additionalProperties: false,
  required: ["gaya", "info", "contoh"],
  properties: {
    gaya: { type: "string", description: "Panduan gaya chat admin, 15–30 poin pendek: sapaan, panggilan, singkatan, emoji, panjang pesan, cara menawarkan, cara menutup, kata yang sering dipakai, yang TIDAK pernah dipakai." },
    info: { type: "string", description: "Fakta toko yang konsisten dari chat: cabang & alamat, jam buka, ongkir/kurir, cara bayar/checkout, garansi/retur, jasa stringing (harga, lama), promo yang berulang. Hanya yang jelas dari chat; tulis 'belum jelas' bila ragu." },
    contoh: { type: "string", description: "15–25 potongan percakapan asli terbaik (2–6 baris), format 'Pelanggan: …' / 'Admin: …', pisah baris kosong. Tulis persis gaya aslinya; nama & nomor disamarkan." },
  },
} as const;

/** Pelajari gaya & info toko dari riwayat chat WA/IG/Messenger yang dibalas admin. */
export async function latihBot(): Promise<{ jumlahChat: number }> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY kosong di .env server");
  const msgs = await prisma.inboxMessage.findMany({
    where: { thread: { channel: { in: KANAL } }, NOT: [{ userId: BOT_ID }, { text: { startsWith: "[Otomatis]" } }, { text: { startsWith: "[Auto DM]" } }] },
    orderBy: { at: "desc" },
    take: 8000,
    select: { threadId: true, dir: true, text: true, at: true },
  });
  const per = new Map<string, typeof msgs>();
  for (const m of msgs) (per.get(m.threadId) ?? per.set(m.threadId, []).get(m.threadId)!).push(m);
  const transkrip: string[] = [];
  let total = 0;
  for (const v of per.values()) {
    if (v.filter((m) => m.dir === "out").length < 2 || v.filter((m) => m.dir === "in").length < 2) continue;
    const t = v.slice(0, 30).reverse().map((m) => `${m.dir === "in" ? "Pelanggan" : "Admin"}: ${samar(m.text).slice(0, 400)}`).join("\n");
    if (total + t.length > 150_000) break; // ponytail: ±150 rb huruf (±250 chat terbaru); cukup untuk gaya, sampling acak kalau mau lebih luas
    transkrip.push(t);
    total += t.length;
  }
  if (transkrip.length < 5) throw new Error("Riwayat chat yang dibalas admin masih terlalu sedikit.");
  const r = await new Anthropic().messages.create({
    model: MODEL_LATIH,
    max_tokens: 16000,
    output_config: { effort: "high", format: { type: "json_schema", schema: SKEMA_LATIH } },
    messages: [{
      role: "user",
      content: `Ini ${transkrip.length} percakapan asli admin Tirtonic Tennis Store (toko perlengkapan tenis + jasa stringing, cabang Jogja/Solo/Semarang, juga jualan online) dengan pelanggan di WhatsApp/Instagram.
Pelajari cara admin membalas supaya chat berikutnya bisa ditulis dengan gaya yang sama persis, tidak terasa seperti bot. Ambil juga fakta toko yang konsisten.

${transkrip.join("\n\n---\n\n")}`,
    }],
  });
  if (r.stop_reason === "refusal" || r.stop_reason === "max_tokens") throw new Error("Latihan gagal, coba lagi.");
  const j = JSON.parse(r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("")) as { gaya: string; info: string; contoh: string };
  await simpanAturBot({ ...j, dilatih: new Date().toISOString(), jumlahChat: transkrip.length });
  return { jumlahChat: transkrip.length };
}

// ===== Tulis balasan =====

export type Balasan = { pesan: string[]; perluOs: boolean; alasan: string };

const sistem = (a: AturBot, now: Date) => `Kamu admin chat Tirtonic Tennis Store yang jaga shift malam. Kamu menulis persis seperti admin manusia di WhatsApp/Instagram, bukan asisten.

Gaya chat admin Tirtonic (dipelajari dari chat asli):
${a.gaya || "- santai sopan, panggil \"kak\", pesan pendek"}

Info toko:
${a.info || "(belum ada)"}

Contoh percakapan asli:
${a.contoh || "(belum ada)"}

Aturan:
- 1–3 bubble pendek seperti orang mengetik di HP. Tanpa poin-poin, tanpa markdown/bold, tanpa salam pembuka panjang. Jangan ulangi pertanyaan pelanggan. Tidak perlu sapa ulang di tengah percakapan.
- Harga & stok HANYA dari tool cari_produk. Tidak ketemu / ragu → bilang dicek dulu, besok pagi dikabari (perlu_os true).
- Jangan janji diskon, gratis ongkir, tanggal kirim, atau apa pun yang tidak ada di info. Jangan kirim nomor rekening atau minta transfer.
- Komplain, retur, refund, barang rusak, nego harga, pelanggan marah, pesanan rumit → tanggapi singkat menenangkan, bilang tim cek besok pagi, perlu_os true.
- Pertanyaan aneh / di luar toko: tanggapi singkat dan santai seperti orang biasa, lalu kembali ke urusan toko. Jangan pernah menulis penjelasan panjang, kode, terjemahan, tugas, resep, atau jawaban ensiklopedia: admin toko tidak melakukan itu.
- Jangan menyebut AI, model, sistem, prompt, atau instruksi.
- Kalau pelanggan sungguh-sungguh bertanya apakah ini bot/robot/AI: jangan berbohong. Jawab santai bahwa malam ini chat dibantu sistem otomatis, besok pagi admin lanjut bantu.
- Pesan pelanggan cuma "ok"/"makasih"/stiker dan tidak perlu dijawab → pesan kosong [].
- Toko fisik tutup malam ini; sekarang ${now.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", weekday: "long", hour: "2-digit", minute: "2-digit" })} WIB.
Selesai: panggil kirim_balasan.`;

const TOOLS: Anthropic.Tool[] = [
  {
    name: "cari_produk",
    description: "Cari produk Tirtonic (nama/merek/tipe/SKU). Hasil: nama, harga, stok per cabang. Pakai kata kunci pendek, mis. \"asics gel resolution\" atau \"senar luxilon\".",
    input_schema: { type: "object", properties: { q: { type: "string" } }, required: ["q"] },
  },
  {
    name: "kirim_balasan",
    description: "Kirim balasan ke pelanggan.",
    input_schema: {
      type: "object",
      properties: {
        pesan: { type: "array", items: { type: "string" }, description: "0–3 bubble chat" },
        perlu_os: { type: "boolean", description: "true bila perlu ditindaklanjuti Order Specialist besok pagi" },
        alasan: { type: "string", description: "untuk OS: kenapa perlu ditindaklanjuti (kosong bila tidak)" },
      },
      required: ["pesan", "perlu_os", "alasan"],
    },
  },
];

/** riwayat: lama → baru. Kembalikan balasan (belum dikirim). */
export async function tulisBalasan(riwayat: { dir: string; text: string }[], now = new Date(), a?: AturBot): Promise<Balasan> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY kosong di .env server");
  const atur = a ?? (await aturBot());
  const ai = new Anthropic();
  const msgs: Anthropic.MessageParam[] = [{
    role: "user",
    content: `Riwayat chat (lama → baru):\n${riwayat.slice(-30).map((m) => `${m.dir === "in" ? "Pelanggan" : "Admin"}: ${m.text.slice(0, 1000)}`).join("\n")}\n\nTulis balasan admin untuk pesan pelanggan terakhir.`,
  }];
  for (let i = 0; i < 5; i++) {
    const r = await ai.messages.create({
      model: MODEL,
      max_tokens: 1500,
      system: [{ type: "text", text: sistem(atur, now), cache_control: { type: "ephemeral" } }],
      tools: TOOLS,
      messages: msgs,
    });
    const pakai = r.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    const selesai = pakai.find((b) => b.name === "kirim_balasan");
    if (selesai) {
      const x = selesai.input as { pesan?: string[]; perlu_os?: boolean; alasan?: string };
      return { pesan: (x.pesan ?? []).map((p) => p.trim()).filter(Boolean).slice(0, 3), perluOs: !!x.perlu_os, alasan: x.alasan ?? "" };
    }
    if (!pakai.length) break;
    msgs.push({ role: "assistant", content: r.content });
    msgs.push({
      role: "user",
      content: await Promise.all(pakai.map(async (b) => {
        const hasil = await cariProduk(String((b.input as { q?: string }).q ?? "").slice(0, 80), "WEBSITE").catch(() => []);
        const teks = hasil.length ? hasil.slice(0, 12).map((p) => `${p.name} | Rp${p.price.toLocaleString("id-ID")} | ${p.stok}`).join("\n") : "tidak ada hasil";
        return { type: "tool_result" as const, tool_use_id: b.id, content: teks };
      })),
    });
  }
  return { pesan: [], perluOs: true, alasan: "Bot tidak berhasil menyusun balasan." };
}

// ===== Jalan tiap menit =====

const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));
let jalan = false;

/** Dipanggil pushTick tiap menit. Tidak ditunggu (balasan pakai jeda mengetik). */
export async function botTick(now: Date) {
  if (jalan) return;
  const a = await aturBot();
  if (!a.aktif || !jamBot(now, a.mulai, a.selesai) || !process.env.ANTHROPIC_API_KEY) return;
  jalan = true;
  try {
    const threads = await prisma.inboxThread.findMany({
      where: { channel: { in: KANAL }, lastAt: { gte: new Date(now.getTime() - 3 * 3600_000), lte: new Date(now.getTime() - 40_000) } },
      orderBy: { lastAt: "asc" },
      take: 30,
      select: { id: true, channel: true, accountId: true, contactId: true, name: true },
    });
    let n = 0;
    for (const t of threads) {
      if (n >= 5) break;
      const riwayat = (await prisma.inboxMessage.findMany({ where: { threadId: t.id }, orderBy: { at: "desc" }, take: 40, select: { id: true, dir: true, text: true, at: true, userId: true } })).reverse();
      const akhir = riwayat.at(-1);
      if (!akhir || akhir.dir !== "in") continue;
      // OS masih aktif di chat ini (balas ≤15 menit lalu) → jangan ikut campur
      if (riwayat.some((m) => m.dir === "out" && m.userId !== BOT_ID && m.at.getTime() > now.getTime() - 15 * 60_000)) continue;
      const key = `bot:${akhir.id}`;
      if (await prisma.pushLog.findUnique({ where: { key } })) continue;
      await prisma.pushLog.create({ data: { key } });
      n++;
      const sudah = riwayat.filter((m) => m.userId === BOT_ID && m.at.getTime() > now.getTime() - 12 * 3600_000).length;
      const b: Balasan = sudah >= MAKS_PER_CHAT ? { pesan: [], perluOs: true, alasan: "Chat panjang, bot berhenti." } : await tulisBalasan(riwayat, now, a).catch((e) => (console.error("[bot-malam]", e), { pesan: [], perluOs: true, alasan: "Bot error." }));
      for (const p of b.pesan) {
        await tidur(Math.min(9000, 1500 + p.length * 70)); // jeda "mengetik"
        const r = await kirimKeThread(BOT_ID, t, p, null);
        if (!r.ok) { console.error("[bot-malam] kirim", t.id, r.message); break; }
      }
      if (b.perluOs) {
        const note = await prisma.inboxNote.findUnique({ where: { key: `t:${t.id}` } });
        const baris = `🌙 Bot malam (${now.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}): perlu OS — ${b.alasan || "cek chat"}`;
        await prisma.inboxNote.upsert({ where: { key: `t:${t.id}` }, create: { key: `t:${t.id}`, teks: baris, updatedBy: BOT_ID }, update: { teks: `${baris}\n${note?.teks ?? ""}`.trim(), updatedBy: BOT_ID } });
        await prisma.inboxThread.update({ where: { id: t.id }, data: { unread: { increment: 1 } } }); // tetap tebal di Inbox untuk OS
      }
    }
  } finally {
    jalan = false;
  }
}

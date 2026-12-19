import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "@/server/db";
import { cariProduk, stokCabang } from "@/server/inbox-satu";
import { websiteSlugs } from "@/server/marketplace/website";
import { kirimKeThread } from "@/server/inbox-kirim";
import { postinganKomentar } from "@/server/meta-inbox";
import { jamBot } from "@/lib/bot-jam";
import { cekKeamanan } from "@/server/keamanan-chat";
import { DEMO, activeShop, fresh } from "@/server/marketplace/sync";
import { shopeeConversations, shopeeMessages, shopeeSendItem, shopeeSendText, type MpMsg } from "@/server/marketplace/shopee";
import { tiktokConversations, tiktokMessages, tiktokSend, tiktokSendText } from "@/server/marketplace/tiktok";

// Bot malam: membalas chat WA / IG / Messenger di Inbox saat Order Specialist tidak jaga (default 21.00–09.00 WIB).
// Gaya bahasa & info toko dipelajari dari riwayat chat admin (latihBot), disimpan di AkSetting.
// Shopee/Tokopedia: isi chat tidak disimpan di Hub → dibaca langsung dari API marketplace (latih & balas).

export const BOT_ID = "bot"; // InboxMessage.userId untuk balasan bot
const MODEL = "claude-sonnet-5-5";
const MODEL_LATIH = "claude-opus-5-5";
// OpenAI: model dipilih di pengaturan (openaiModel); kosong = OPENAI_MODEL di .env, atau model GPT terbaru di akun.
let modelTerbaru: { at: number; id: string } | null = null;
/** Model chat GPT di akun OpenAI, terbaru dulu (tanpa mini/nano/audio/realtime/gambar/suara). */
export async function daftarModelOpenai(): Promise<string[]> {
  if (!process.env.OPENAI_API_KEY) return [];
  const r = await fetch("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, signal: AbortSignal.timeout(15000) });
  const j = (await r.json().catch(() => ({}))) as { data?: { id: string; created: number }[] };
  return (j.data ?? [])
    .filter((m) => /^(gpt-\d|o\d|chatgpt)/.test(m.id) && !/audio|realtime|image|tts|transcribe|search|instruct|codex|embedding|moderation/.test(m.id))
    .sort((a, b) => b.created - a.created)
    .map((m) => m.id);
}
async function modelOpenai(dipilih?: string) {
  if (dipilih) return dipilih;
  if (process.env.OPENAI_MODEL) return process.env.OPENAI_MODEL;
  if (!modelTerbaru || Date.now() - modelTerbaru.at > 86400_000) {
    const semua = await daftarModelOpenai();
    const id = semua.find((m) => /^gpt-\d/.test(m) && !/mini|nano/.test(m)) ?? semua[0];
    if (!id) throw new Error("OpenAI: tidak ada model GPT yang bisa dipakai di akun ini");
    modelTerbaru = { at: Date.now(), id };
  }
  return modelTerbaru.id;
}
const KANAL = ["WA", "IG", "FB"];
const MAKS_PER_CHAT = 15; // balasan bot per chat per 12 jam, lebih dari itu → serahkan ke OS

export type AturBot = { ai: "openai" | "claude"; openaiModel?: string; aktif: boolean; komentar?: boolean; mulai: string; selesai: string; gaya: string; info: string; contoh: string; dilatih?: string; jumlahChat?: number };
// Isi bawaan (dipakai kalau kolom di pengaturan kosong). Latihan otomatis menyempurnakannya dari chat asli.
const GAYA_AWAL = `- Panggil pelanggan "kak". Sebut diri "aku", jangan "saya" yang kaku.
- Pesan pendek, 1 kalimat per bubble. Maksimal 3 bubble sekali balas.
- Bahasa santai sopan seperti admin toko yang ramah: "yaa", "siap kak", "boleh kak", "sebentar ya kak".
- Huruf kecil di awal pesan boleh. Jangan rapi seperti email.
- Emoji jarang, paling 1 sesekali: 🙏 😊 👍.
- Langsung jawab intinya. Jangan buka dengan "Terima kasih telah menghubungi" atau "Baik, saya akan membantu".
- Jangan ulangi pertanyaan pelanggan. Jangan merangkum.
- Tanpa poin-poin, nomor urut, tanda bintang, atau huruf tebal.
- Harga ditulis "Rp1.250.000" atau "1,25jt".
- Stok ada: sebut ukuran/warna yang ready + harga, lalu tawarkan ringan ("mau dibantu order kak?").
- Stok kosong: bilang kosong, tawarkan yang mirip kalau ada.
- Ragu atau belum ada datanya: "aku cek dulu ya kak, besok pagi aku kabari".
- Tutup singkat: "siap kak", "ditunggu ordernya kak 🙏".
- Jangan pakai: "tentu", "dengan senang hati", "sebagai admin", "apakah ada lagi yang bisa saya bantu".`;
const INFO_AWAL = `Tirtonic Tennis Store: toko perlengkapan tenis (raket, sepatu, senar, grip, tas, bola, aksesoris) + jasa pasang senar. Semua produk original.

Cabang, buka setiap hari 09.00–21.00 WIB:
- Jogja: Jl. Sedan Asri No.84, Sariharjo, Ngaglik, Sleman (area Palagan)
- Solo: Jl. Samratulangi No.20, Kerten, Laweyan, Surakarta (dekat Manahan)
- Semarang: Jl. Pekunden Dalam No.19C, Pekunden, Semarang Tengah (dekat Simpang Lima)

Jasa:
- Stringing 2 knots / 4 knots: Rp35.000 (senar beli di Tirtonic)
- Stringing bawa senar sendiri: Rp50.000
- Stencil logo raket: Rp20.000
- Lama pengerjaan stringing: belum pasti, bilang dicek dulu

Belanja online: website tirtonic.com, Shopee, Tokopedia.
Order lewat chat WA/IG: admin kirim link pesanan, pelanggan bayar transfer sesuai nominal di link (link dikirim admin besok pagi).
Kirim ke seluruh Indonesia, ongkir dihitung saat checkout sesuai alamat. Pesanan malam diproses besok pagi.
Ambil di toko: tunjukkan kode pesanan.
Garansi, tukar ukuran, retur, promo/diskon: belum ada di info → bilang dicek dulu, perlu OS.`;
const CONTOH_AWAL = `Pelanggan: kak asics gel resolution 42 ready?
Admin: ready kak ukuran 42
Admin: harganya Rp2.499.000 yaa
Admin: mau dibantu order sekalian kak?

Pelanggan: senar luxilon alu power ada?
Admin: ada kak
Admin: mau sekalian dipasangin? jasa stringingnya 35rb

Pelanggan: kalo pasang senar bawa sendiri berapa
Admin: 50rb kak 🙏

Pelanggan: tokonya buka jam berapa ya
Admin: tiap hari jam 9 pagi sampai 9 malam kak

Pelanggan: bisa kurang ga kak harganya
Admin: untuk harga aku cek dulu ya kak
Admin: besok pagi aku kabari lagi 🙏

Pelanggan: barang saya kok belum sampai ya
Admin: waduh maaf ya kak
Admin: aku cek dulu ke tim pengiriman, besok pagi aku kabari

Pelanggan: kak bisa bantu kerjain tugas bahasa inggris ga
Admin: wah kalo itu aku nyerah kak hehe
Admin: kalo cari raket atau sepatu tenis aku bisa bantu 😄

Pelanggan: oke makasih kak
Admin: siap kak, ditunggu ordernya 🙏`;
const AWAL: AturBot = { ai: "openai", aktif: false, komentar: true, mulai: "21:00", selesai: "09:00", gaya: GAYA_AWAL, info: INFO_AWAL, contoh: CONTOH_AWAL };

export async function aturBot(): Promise<AturBot> {
  const s = await prisma.akSetting.findUnique({ where: { key: "bot:malam" } });
  const v = { ...AWAL, ...(s ? (JSON.parse(s.value) as Partial<AturBot>) : {}) };
  return { ...v, gaya: v.gaya.trim() || GAYA_AWAL, info: v.info.trim() || INFO_AWAL, contoh: v.contoh.trim() || CONTOH_AWAL };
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
  const atur = await aturBot();
  cekKunci(atur.ai);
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
  // chat Shopee/Tokopedia terbaru (API hanya memberi percakapan terakhir)
  for (const platform of MP) {
    const s = await tokoMp(platform).catch(() => null);
    if (!s) continue;
    const convs = await (platform === "SHOPEE" ? shopeeConversations(s.accessToken, s.shopId) : tiktokConversations(s.accessToken, s.cipher ?? "")).catch(() => []);
    for (const c of convs) {
      const ms = await pesanMp(platform, s, c.id).catch(() => [] as MpMsg[]);
      const isi = ms.filter((m) => !m.system && !m.bot);
      if (isi.filter((m) => m.mine).length < 1 || isi.filter((m) => !m.mine).length < 1) continue;
      transkrip.push(`[Chat ${platform === "SHOPEE" ? "Shopee" : "Tokopedia"}]\n` + isi.map((m) => `${m.mine ? "Admin" : "Pelanggan"}: ${samar(teksMp(m)).slice(0, 400)}`).join("\n"));
    }
  }
  if (transkrip.length < 5) throw new Error("Riwayat chat yang dibalas admin masih terlalu sedikit.");
  const isi = `Ini ${transkrip.length} percakapan asli admin Tirtonic Tennis Store (toko perlengkapan tenis + jasa stringing, cabang Jogja/Solo/Semarang, juga jualan online) dengan pelanggan di WhatsApp/Instagram/Shopee/Tokopedia. Di Shopee/Tokopedia admin tidak boleh memberi nomor WA atau link luar.
Pelajari cara admin membalas supaya chat berikutnya bisa ditulis dengan gaya yang sama persis, tidak terasa seperti bot. Ambil juga fakta toko yang konsisten.
Mulai dari panduan sekarang di bawah: pertahankan yang benar, perbaiki yang beda dengan chat asli, tambahkan yang baru. Info toko: jangan hapus alamat/jam/harga jasa yang sudah ada kecuali chat jelas membantahnya. Aturan "jangan pakai kata …" tetap dipertahankan.

Panduan gaya sekarang:
${atur.gaya}

Info toko sekarang:
${atur.info}

${transkrip.join("\n\n---\n\n")}`;
  let teks: string;
  if (atur.ai === "openai") {
    teks = String((await openai({ messages: [{ role: "user", content: isi }], response_format: { type: "json_schema", json_schema: { name: "latih", strict: true, schema: SKEMA_LATIH } } })).content ?? "");
  } else {
    const r = await new Anthropic().messages.create({
      model: MODEL_LATIH,
      max_tokens: 16000,
      output_config: { effort: "high", format: { type: "json_schema", schema: SKEMA_LATIH } },
      messages: [{ role: "user", content: isi }],
    });
    if (r.stop_reason === "refusal" || r.stop_reason === "max_tokens") throw new Error("Latihan gagal, coba lagi.");
    teks = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  }
  const j = JSON.parse(teks) as { gaya: string; info: string; contoh: string };
  await simpanAturBot({ ...j, dilatih: new Date().toISOString(), jumlahChat: transkrip.length });
  return { jumlahChat: transkrip.length };
}

// ===== Penyedia AI =====

function cekKunci(ai: AturBot["ai"]) {
  const k = ai === "openai" ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY";
  if (!process.env[k]) throw new Error(`${k} kosong di .env server`);
}
type Oa = { role: string; content?: unknown; tool_call_id?: string; tool_calls?: { id: string; type: string; function: { name: string; arguments: string } }[] };
/** OpenAI Chat Completions (fetch, tanpa SDK). Kembalikan pesan assistant. */
async function openai(body: Record<string, unknown>): Promise<Oa> {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ model: await modelOpenai((await aturBot()).openaiModel), ...body }),
    signal: AbortSignal.timeout(300_000),
  });
  const j = (await r.json().catch(() => ({}))) as { error?: { message?: string }; choices?: { message: Oa }[] };
  if (!r.ok || !j.choices?.[0]) throw new Error(`OpenAI: ${j.error?.message ?? `HTTP ${r.status}`}`);
  return j.choices[0].message;
}

/** Foto chat → base64 (URL CDN, URL /api/file Hub, atau kunci storage). Gagal / bukan gambar / > 5 MB → null. */
async function gambar(url: string): Promise<{ mime: "image/jpeg" | "image/png" | "image/webp" | "image/gif"; b64: string } | null> {
  try {
    const data = url.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/); // foto dari Uji coba
    if (data) return data[2].length <= 7_000_000 ? { mime: data[1] as "image/jpeg", b64: data[2] } : null;
    const key = url.match(/\/api\/file\?key=([^&]+)/)?.[1];
    let buf: Buffer, type: string;
    if (key || !/^https?:\/\//.test(url)) {
      const { getObject } = await import("@/server/storage");
      const k = key ? decodeURIComponent(key) : url;
      buf = await getObject(k);
      type = /\.png$/i.test(k) ? "image/png" : /\.webp$/i.test(k) ? "image/webp" : "image/jpeg";
    } else {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
      type = (r.headers.get("content-type") ?? "").split(";")[0];
      if (!r.ok || !type.startsWith("image/")) return null;
      buf = Buffer.from(await r.arrayBuffer());
    }
    const mime = (["image/png", "image/webp", "image/gif"].includes(type) ? type : "image/jpeg") as "image/jpeg";
    return buf.length && buf.length <= 5_000_000 ? { mime, b64: buf.toString("base64") } : null;
  } catch {
    return null;
  }
}

// ===== Tulis balasan =====

export type Balasan = { pesan: string[]; perluOs: boolean; alasan: string; kartu?: string };

const sistem = (a: AturBot, now: Date, mp?: string) => `Kamu admin chat Tirtonic Tennis Store yang jaga shift malam. Kamu menulis persis seperti admin manusia di WhatsApp/Instagram, bukan asisten.

Gaya chat admin Tirtonic (dipelajari dari chat asli):
${a.gaya || "- santai sopan, panggil \"kak\", pesan pendek"}

Info toko:
${a.info || "(belum ada)"}

Contoh percakapan asli:
${a.contoh || "(belum ada)"}

Aturan:
- 1–3 bubble pendek seperti orang mengetik di HP. Tanpa poin-poin, tanpa markdown/bold, tanpa salam pembuka panjang. Jangan ulangi pertanyaan pelanggan. Tidak perlu sapa ulang di tengah percakapan.
- Pertanyaan spek, bahan, berat, ukuran, fitur, cocok untuk siapa → pakai detail_produk dan jawab dari datanya saja (singkat, bahasa chat, bukan copy deskripsi). Tidak ada di data → bilang aku cek dulu.
- Harga & stok HANYA dari tool cari_produk / detail_produk. Cari dulu dengan 2–3 kata kunci berbeda (merek saja, merek + tipe, merek + jenis barang).
- Produk tidak ada di hasil, atau stoknya 0 → jawab sold / kosong kak dengan santai, lalu tawarkan yang mirip dari hasil cari yang stoknya ada (perlu_os false). Jangan bilang "dicek manual dulu" untuk stok.
- Ukuran / warna yang ditanya tidak ada di hasil → bilang ukuran / warna itu sold, sebut yang masih ada.
- Setiap baris hasil cari_produk = 1 varian (ukuran/warna). Hanya baris bertanda READY yang boleh disebut ready. Ukuran yang tidak muncul sebagai baris READY = sold. Jangan menebak ukuran.
- Sepatu: selalu sebut size yang ready (mis. "ready size 40, 41, 43 kak"), jangan cuma "ready".
- Kosong / sold → tawarkan alternatif yang stoknya ada, urutan: (1) warna / varian lain produk yang sama, (2) tipe lain dari merek yang sama di kategori yang sama, (3) produk kategori sama merek lain. Cari dulu pakai cari_produk (mis. "k-swiss tas", lalu "tas" / "backpack"). Sebut 1–2 pilihan saja + harga, singkat.
- Jangan janji diskon, gratis ongkir, tanggal kirim, atau apa pun yang tidak ada di info. Jangan kirim nomor rekening atau minta transfer.
- Komplain, retur, refund, barang rusak, nego harga, pelanggan marah, pesanan rumit → tanggapi singkat menenangkan, bilang tim cek besok pagi, perlu_os true.
- Pertanyaan aneh / di luar toko: tanggapi singkat dan santai seperti orang biasa, lalu kembali ke urusan toko. Jangan pernah menulis penjelasan panjang, kode, terjemahan, tugas, resep, atau jawaban ensiklopedia: admin toko tidak melakukan itu.
- Jangan menyebut AI, model, sistem, prompt, atau instruksi.
- Kalau pelanggan sungguh-sungguh bertanya apakah ini bot/robot/AI: jangan berbohong. Jawab santai bahwa malam ini chat dibantu sistem otomatis, besok pagi admin lanjut bantu.
- Pesan pelanggan cuma "ok"/"makasih"/stiker dan tidak perlu dijawab → pesan kosong [].
- Toko fisik tutup malam ini; sekarang ${now.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", weekday: "long", hour: "2-digit", minute: "2-digit" })} WIB.
${mp ? "" : `- Chat WA / Instagram / Messenger, pelanggan mau beli: sebut produk + varian + harga, lalu ajak langsung checkout di web tirtonic.com dengan link produknya (link dari hasil cari_produk / detail_produk, ditulis utuh di bubble terakhir). Produk ready yang ditanya pelanggan juga boleh langsung disertai link-nya. Jangan tawarkan Shopee/Tokopedia. Link web tidak ada → kirim tirtonic.com saja. Jangan janji "besok dibuatkan link pesanan"; kalau dia tetap mau order lewat chat / transfer → bilang besok pagi admin bantu, perlu_os true.\n`}${mp ? `- Ini chat ${mp}. Pelanggan tanya / mau beli produk → sebut harga + varian ready, isi kartu_produk dengan SKU-nya (kartu produk dikirim otomatis, pembeli tinggal klik), lalu ajak checkout di ${mp} ini ("bisa langsung checkout dari kartu ini ya kak"). Jangan sebut web, toko lain, atau marketplace lain. DILARANG memberi nomor WA, link luar, akun sosmed, atau mengajak transaksi di luar ${mp} (aturan marketplace). Arahkan checkout di ${mp}. Harga yang disebut = harga ${mp} dari cari_produk.\n` : ""}Selesai: panggil kirim_balasan.`;

const TOOLS: Anthropic.Tool[] = [
  {
    name: "cari_produk",
    description: "Cari produk Tirtonic (nama/merek/tipe/SKU). Hasil: 1 baris per varian (ukuran/warna) dengan SKU, harga, READY/SOLD, stok per cabang. Pakai kata kunci pendek, mis. \"asics gel resolution\" atau \"senar luxilon\".",
    input_schema: { type: "object", properties: { q: { type: "string" } }, required: ["q"] },
  },
  {
    name: "detail_produk",
    description: "Detail lengkap 1 produk dari Produk Master: merek, kategori, deskripsi, spesifikasi/atribut, berat, dimensi, semua varian + harga + stok web/marketplace/cabang. Pakai SKU dari cari_produk (paling tepat) atau nama produk. Untuk pertanyaan spek, bahan, berat, ukuran grip, cocok untuk siapa, dll.",
    input_schema: { type: "object", properties: { q: { type: "string", description: "SKU atau nama produk" } }, required: ["q"] },
  },
  {
    name: "kirim_balasan",
    description: "Kirim balasan ke pelanggan.",
    input_schema: {
      type: "object",
      properties: {
        pesan: { type: "array", items: { type: "string" }, description: "0–3 bubble chat" },
        perlu_os: { type: "boolean", description: "true bila perlu ditindaklanjuti Order Specialist besok pagi" },
        kartu_produk: { type: "string", description: "Hanya chat Shopee/Tokopedia: SKU produk yang dibahas (dari cari_produk) → kartu produk dikirim setelah pesan supaya pembeli tinggal klik & checkout. Kosong bila tidak perlu." },
        alasan: { type: "string", description: "untuk OS: kenapa perlu ditindaklanjuti (kosong bila tidak)" },
      },
      required: ["pesan", "perlu_os", "alasan"],
    },
  },
];

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "");
/** Cari produk tanpa harus persis: "k-swiss tas pink" → semua kata ada di nama (tanda hubung/spasi diabaikan). */
async function cariLonggar(q: string, kanal: string) {
  const persis = await cariProduk(q, kanal).catch(() => []);
  if (persis.length) return persis;
  const kata = q.split(/\s+/).map(norm).filter((w) => w.length >= 2);
  if (!kata.length) return [];
  // kandidat dari kata terpanjang (biasanya merek/tipe), lalu disaring semua kata; kurang → minimal separuh kata
  const dasar = [...kata].sort((a, b) => b.length - a.length);
  for (const k of dasar.slice(0, 2)) {
    const calon = await cariProduk(q.split(/\s+/).find((w) => norm(w) === k) ?? k, kanal).catch(() => []);
    const skor = (n: string) => kata.filter((w) => norm(n).includes(w)).length;
    const cocok = calon.filter((p) => skor(p.name) === kata.length);
    if (cocok.length) return cocok;
    const sebagian = calon.filter((p) => skor(p.name) >= Math.ceil(kata.length / 2)).sort((a, b) => skor(b.name) - skor(a.name));
    if (sebagian.length) return sebagian;
  }
  return [];
}

const polos = (html: string) => html.replace(/<br\s*\/?>|<\/p>|<\/li>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\n{3,}/g, "\n\n").trim();

// id produk web → slug (link /product/<nama-produk>), disimpan 30 menit
let slugWeb: { at: number; m: Map<string, string> } | null = null;
async function urlWeb(id: string) {
  if (!slugWeb || Date.now() - slugWeb.at > 30 * 60_000) slugWeb = { at: Date.now(), m: await websiteSlugs().catch(() => slugWeb?.m ?? new Map<string, string>()) };
  return `https://tirtonic.com/product/${slugWeb.m.get(id) ?? id}`;
}

/** Link produk per toko: web tirtonic.com/product/<id>, Shopee, Tokopedia (detailUrl). */
async function link(p: { platform: string; itemId: string; shopId: string }, lain: { platform: string; itemId: string; shopId: string }[], prod: { platform: string; productId: string; detailUrl: string | null }[]) {
  const semua = [p, ...lain];
  const web = semua.find((x) => x.platform === "WEBSITE");
  const shp = semua.find((x) => x.platform === "SHOPEE");
  const tok = prod.find((x) => x.platform === "TOKOPEDIA" && x.detailUrl)?.detailUrl;
  return [web && `web: ${await urlWeb(web.itemId)}`, shp && `shopee: https://shopee.co.id/product/${shp.shopId}/${shp.itemId}`, tok && `tokopedia: ${tok}`].filter((x): x is string => !!x);
}

/** Semua data Produk Master untuk 1 produk (cari pakai SKU dulu, lalu nama). */
async function detail(q: string, kanal: string): Promise<string> {
  const k = q.trim();
  if (!k) return "tidak ada hasil";
  let pilih = await prisma.marketplaceItem.findFirst({ where: { deletedAt: null, OR: [{ localSku: { equals: k, mode: "insensitive" } }, { sku: { equals: k, mode: "insensitive" } }] }, orderBy: { platform: "desc" } });
  if (!pilih) {
    const c = (await cariLonggar(k, kanal))[0];
    if (!c) return "tidak ada hasil";
    pilih = c.key.startsWith("id:")
      ? await prisma.marketplaceItem.findFirst({ where: { platform: c.key.split(":")[1], itemId: c.key.split(":")[2] } })
      : await prisma.marketplaceItem.findFirst({ where: { deletedAt: null, OR: [{ localSku: { equals: c.key, mode: "insensitive" } }, { sku: { equals: c.key, mode: "insensitive" } }] } });
    if (!pilih) return "tidak ada hasil";
  }
  // listing yang sama (semua varian) + listing produk ini di platform lain lewat SKU varian
  const varian = await prisma.marketplaceItem.findMany({ where: { platform: pilih.platform, itemId: pilih.itemId, deletedAt: null }, orderBy: { variant: "asc" } });
  const skus = varian.map((v) => v.localSku ?? v.sku).filter((x): x is string => !!x);
  const lain = skus.length ? await prisma.marketplaceItem.findMany({ where: { deletedAt: null, OR: [{ localSku: { in: skus, mode: "insensitive" } }, { sku: { in: skus, mode: "insensitive" } }] }, select: { platform: true, itemId: true, shopId: true, sku: true, localSku: true, price: true, stock: true } }) : [];
  const per = (sku: string | null) => lain.filter((l) => sku && [l.localSku, l.sku].some((x) => x?.toLowerCase() === sku.toLowerCase()));
  const prod = await prisma.marketplaceProduct.findMany({ where: { OR: [{ platform: pilih.platform, productId: pilih.itemId }, ...[...new Set(lain.map((l) => `${l.platform}:${l.itemId}`))].map((x) => ({ platform: x.split(":")[0], productId: x.split(":")[1] }))] } });
  const utama = prod.find((p) => p.platform === pilih!.platform && p.productId === pilih!.itemId) ?? prod[0];
  const desk = prod.map((p) => p.description).find((d) => d && d.length > 30);
  const attr = ((utama?.attributes as { name: string; value: string }[] | null) ?? []).filter((a) => a?.name && a?.value).map((a) => `${a.name}: ${a.value}`);
  const baris = await Promise.all(varian.map(async (v) => {
    const sku = v.localSku ?? v.sku;
    const ls = per(sku);
    const harga = (ls.find((l) => l.platform === kanal) ?? v).price;
    const web = ls.find((l) => l.platform === kanal)?.stock;
    const cab = sku ? await stokCabang(sku.toLowerCase(), v.stock) : `Stok ${v.stock}`;
    const ready = web != null ? web > 0 : !/^Stok 0$/.test(cab);
    return `- ${v.variant || "(tanpa varian)"} | SKU ${sku ?? "-"} | Rp${harga.toLocaleString("id-ID")} | ${ready ? "READY" : "SOLD"}${web != null ? ` ${kanal === "WEBSITE" ? "web" : kanal.toLowerCase()} ${web}` : ""} · cabang: ${cab} | ada di: ${[...new Set(ls.map((l) => l.platform.toLowerCase()))].join(", ") || pilih!.platform.toLowerCase()}`;
  }));
  return [
    `Produk: ${pilih.localName ?? pilih.name}`,
    utama?.brand && `Merek: ${utama.brand}`,
    utama?.category && `Kategori: ${utama.category}`,
    utama?.weight && `Berat: ${utama.weight}`,
    utama?.dimensions && `Dimensi: ${utama.dimensions}`,
    attr.length && `Spesifikasi:\n${attr.slice(0, 30).join("\n")}`,
    desk && `Deskripsi:\n${polos(desk).slice(0, 2500)}`,
    `Varian:\n${baris.join("\n")}`,
    `Link checkout:\n${(await link(pilih, lain, prod)).join("\n") || "(tidak ada)"}`,
  ].filter(Boolean).join("\n");
}

/** riwayat: lama → baru. Kembalikan balasan (belum dikirim). */
export async function tulisBalasan(riwayat: { dir: string; text: string; img?: string | null }[], now = new Date(), a?: AturBot, mp?: "SHOPEE" | "TOKOPEDIA", komentar = false): Promise<Balasan> {
  const atur = a ?? (await aturBot());
  cekKunci(atur.ai);
  const sys = sistem(atur, now, mp && (mp === "SHOPEE" ? "Shopee" : "Tokopedia")) + (komentar ? KOMENTAR : "");
  const cari = async (q: unknown) => {
    const hasil = (await cariLonggar(String(q ?? "").slice(0, 80), mp ?? "WEBSITE")).slice(0, 25);
    if (!hasil.length) return "tidak ada hasil";
    // stok: chat WA/IG/FB ikut stok tirtonic.com (listing WEBSITE) kalau ada, marketplace ikut listing marketplace itu; selain itu stok cabang
    const skus = hasil.map((p) => p.key).filter((k) => !k.startsWith("id:"));
    const plat = mp ?? "WEBSITE";
    const listing = skus.length ? await prisma.marketplaceItem.findMany({ where: { platform: plat, deletedAt: null, OR: [{ localSku: { in: skus, mode: "insensitive" } }, { sku: { in: skus, mode: "insensitive" } }] }, select: { sku: true, localSku: true, stock: true, itemId: true } }) : [];
    const stokListing = new Map<string, number>();
    const webId = new Map<string, string>(); // SKU → id produk tirtonic.com (link detail)
    for (const l of listing) for (const k of [l.localSku, l.sku]) if (k) { stokListing.set(k.toLowerCase(), Math.max(stokListing.get(k.toLowerCase()) ?? 0, l.stock)); webId.set(k.toLowerCase(), l.itemId); }
    const urls = new Map(await Promise.all([...new Set(webId.values())].map(async (id) => [id, await urlWeb(id)] as const)));
    return hasil.map((p) => {
      const n = stokListing.get(p.key);
      const ready = n != null ? n > 0 : !/^Stok 0$/.test(p.stok);
      const cabang = /^Stok \d+$/.test(p.stok) ? "" : ` · cabang: ${p.stok}`;
      return `${p.name} | SKU ${p.key.startsWith("id:") ? "-" : p.key.toUpperCase()} | Rp${p.price.toLocaleString("id-ID")} | ${ready ? `READY ${n != null ? `${n} (${plat === "WEBSITE" ? "web" : plat.toLowerCase()})` : p.stok}${n != null ? cabang : ""}` : "SOLD (stok 0)"}${plat === "WEBSITE" && webId.get(p.key) ? ` | link ${urls.get(webId.get(p.key)!)}` : ""}`;
    }).join("\n");
  };
  const alat = (nama: string, input: { q?: string }) => (nama === "detail_produk" ? detail(String(input.q ?? "").slice(0, 80), mp ?? "WEBSITE") : cari(input.q));
  const hasil = (x: { pesan?: string[]; perlu_os?: boolean; alasan?: string; kartu_produk?: string }): Balasan => ({ pesan: (x.pesan ?? []).map((p) => p.trim()).filter(Boolean).slice(0, 3), perluOs: !!x.perlu_os, alasan: x.alasan ?? "", ...(mp && x.kartu_produk?.trim() ? { kartu: x.kartu_produk.trim() } : {}) });
  // foto dari pelanggan (produk, screenshot, kartu iklan IG): 3 terakhir di 10 pesan terakhir, ikut dikirim ke AI
  const r30 = riwayat.slice(-30);
  const fotoIdx = r30.map((m, i) => (m.img && i >= r30.length - 10 ? i : -1)).filter((i) => i >= 0).slice(-3);
  const fotos = (await Promise.all(fotoIdx.map((i) => gambar(r30[i].img!)))).map((f, k) => (f ? { ...f, no: k + 1, i: fotoIdx[k] } : null)).filter((f): f is NonNullable<typeof f> => !!f);
  const tanya = `Riwayat chat (lama → baru):\n${r30.map((m, i) => { const f = fotos.find((x) => x.i === i); return `${m.dir === "in" ? "Pelanggan" : "Admin"}: ${m.text.slice(0, 1000)}${f ? ` (lihat foto ${f.no})` : ""}`; }).join("\n")}\n\nTulis balasan admin untuk pesan pelanggan terakhir.${fotos.length ? " Foto terlampir: kenali produknya (merek, tipe, warna) lalu cari_produk; jangan bilang tidak bisa melihat foto." : ""}`;
  if (atur.ai === "openai") {
    const msgs: Oa[] = [{ role: "system", content: sys }, { role: "user", content: fotos.length ? [{ type: "text", text: tanya }, ...fotos.map((f) => ({ type: "image_url", image_url: { url: `data:${f.mime};base64,${f.b64}` } }))] : tanya }];
    const tools = TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } }));
    for (let i = 0; i < 5; i++) {
      const m = await openai({ messages: msgs, tools });
      const calls = m.tool_calls ?? [];
      const selesai = calls.find((c) => c.function.name === "kirim_balasan");
      if (selesai) return hasil(JSON.parse(selesai.function.arguments || "{}"));
      if (!calls.length) break;
      msgs.push(m);
      for (const c of calls) msgs.push({ role: "tool", tool_call_id: c.id, content: await alat(c.function.name, JSON.parse(c.function.arguments || "{}") as { q?: string }) });
    }
    return { pesan: [], perluOs: true, alasan: "Bot tidak berhasil menyusun balasan." };
  }
  const ai = new Anthropic();
  const msgs: Anthropic.MessageParam[] = [{ role: "user", content: [...fotos.map((f) => ({ type: "image" as const, source: { type: "base64" as const, media_type: f.mime, data: f.b64 } })), { type: "text" as const, text: tanya }] }];
  for (let i = 0; i < 5; i++) {
    const r = await ai.messages.create({
      model: MODEL,
      max_tokens: 1500,
      system: [{ type: "text", text: sys, cache_control: { type: "ephemeral" } }],
      tools: TOOLS,
      messages: msgs,
    });
    const pakai = r.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    const selesai = pakai.find((b) => b.name === "kirim_balasan");
    if (selesai) return hasil(selesai.input as { pesan?: string[] });
    if (!pakai.length) break;
    msgs.push({ role: "assistant", content: r.content });
    msgs.push({
      role: "user",
      content: await Promise.all(pakai.map(async (b) => ({ type: "tool_result" as const, tool_use_id: b.id, content: await alat(b.name, b.input as { q?: string }) }))),
    });
  }
  return { pesan: [], perluOs: true, alasan: "Bot tidak berhasil menyusun balasan." };
}

// ===== Jalan tiap menit =====

const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Log 50 kejadian bot terakhir (memori proses; hilang saat server restart) — tampil di halaman Bot. */
// globalThis: instrumentation (pushTick) & halaman dibundel terpisah → modul beda, array harus dibagi lewat global.
export const logBot: string[] = ((globalThis as { __logBot?: string[] }).__logBot ??= []);
const catatLog = (t: string) => { logBot.unshift(`${new Date().toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta" })} ${t}`); logBot.length = Math.min(logBot.length, 50); };
const JEDA_KOMENTAR = 5 * 60_000; // balas komentar IG 5 menit setelah komentar masuk
const KOMENTAR = `

PENTING — ini BALASAN KOMENTAR PUBLIK di postingan Instagram Tirtonic (bukan chat, bukan shift malam). Aturan ini menimpa aturan di atas:
- Abaikan semua soal shift malam / toko tutup / "besok pagi". Jangan menyebut malam.
- Tepat 1 bubble, maksimal 3 kalimat pendek, ramah, boleh 1 emoji. Dibaca semua orang.
- Produk yang dibahas = produk di postingan yang dikomentari (caption + foto terlampir), kecuali pelanggan menyebut produk lain.
- Pertanyaan harga/stok/ukuran → WAJIB cari_produk dulu, lalu jawab langsung di komentar: ready/sold untuk ukuran/varian yang ditanya + harga. Jangan menyuruh DM hanya untuk cek stok.
- Sold / ukuran tidak ada → bilang sold, lalu sarankan 1–2 alternatif yang READY (ukuran/warna lain produk sama, lalu tipe/merek lain sekelas) + harga.
- Tutup dengan ajakan checkout di tirtonic.com (tanpa link panjang) atau DM kalau mau dibantu order.
- Pujian / tag teman / emoji saja → balas terima kasih singkat dan hangat.
- Komplain, pesanan, data pribadi, nego → minta lanjut lewat DM, perlu_os true. Jangan bahas detail di publik.
- Spam, kasar, atau tidak jelas → pesan kosong [].`;
let jalan = false;

/** Dipanggil pushTick tiap menit. Tidak ditunggu (balasan pakai jeda mengetik). */
let cobaLatih = 0;

export async function botTick(now: Date) {
  if (jalan) return;
  const a = await aturBot();
  // latih otomatis dari chat asli: pertama kali, lalu tiap 7 hari (di luar jam jaga; gagal → coba lagi 6 jam kemudian)
  const umur = a.dilatih ? now.getTime() - Date.parse(a.dilatih) : Infinity;
  if (a.aktif && umur > 7 * 86400_000 && !jamBot(now, a.mulai, a.selesai) && now.getTime() - cobaLatih > 6 * 3600_000) {
    cobaLatih = now.getTime();
    void latihBot().catch((e) => console.error("[bot-malam] latih", e instanceof Error ? e.message : e));
  }
  // Mode komentar IG: hanya balas komentar IG, 24 jam, jeda 5 menit. Chat WA/DM/Messenger/marketplace tidak dibalas.
  const komentar = a.komentar !== false;
  if (komentar && now.getMinutes() % 10 === 0) catatLog(`tick: aktif=${a.aktif} kunci=${!!process.env[a.ai === "openai" ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY"]}`);
  if (!a.aktif || (!komentar && !jamBot(now, a.mulai, a.selesai)) || !process.env[a.ai === "openai" ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY"]) return;
  jalan = true;
  try {
    const threads = await prisma.inboxThread.findMany({
      where: { channel: { in: komentar ? ["IGK"] : KANAL }, lastAt: { gte: new Date(now.getTime() - 3 * 3600_000), lte: new Date(now.getTime() - (komentar ? JEDA_KOMENTAR : 40_000)) } },
      orderBy: { lastAt: "asc" },
      take: 30,
      select: { id: true, channel: true, accountId: true, contactId: true, name: true },
    });
    if (komentar && threads.length) catatLog(`cek ${threads.length} percakapan komentar`);
    let n = 0;
    for (const t of threads) {
      if (n >= 5) break;
      // Auto DM komentar (kata kunci) bukan balasan admin → diabaikan, bot tetap balas komentarnya.
      const riwayat = (await prisma.inboxMessage.findMany({ where: { threadId: t.id, NOT: { text: { startsWith: "[Auto DM]" } } }, orderBy: { at: "desc" }, take: 40, select: { id: true, dir: true, text: true, at: true, userId: true, mediaUrl: true, metaId: true } })).reverse();
      const akhir = riwayat.at(-1);
      if (!akhir || akhir.dir !== "in") { if (komentar) catatLog(`${t.name ?? t.contactId}: lewati, pesan terakhir bukan dari pelanggan`); continue; }
      // OS masih aktif di chat ini (balas ≤15 menit lalu) → jangan ikut campur
      if (riwayat.some((m) => m.dir === "out" && m.userId !== BOT_ID && m.at.getTime() > now.getTime() - 15 * 60_000)) { catatLog(`${t.name ?? t.contactId}: lewati, admin baru membalas`); continue; }
      const key = `bot:${akhir.id}`;
      if (await prisma.pushLog.findUnique({ where: { key } })) continue;
      await prisma.pushLog.create({ data: { key } });
      n++;
      const sudah = riwayat.filter((m) => m.userId === BOT_ID && m.at.getTime() > now.getTime() - 12 * 3600_000).length;
      // komentar: sisipkan postingan yang dikomentari (caption + foto) sebelum komentar terakhir → AI tahu produknya
      const isi = riwayat.map((m) => ({ ...m, img: m.dir === "in" ? m.mediaUrl : null }));
      const post = komentar && akhir.metaId?.startsWith("c:") ? await postinganKomentar(akhir.metaId.slice(2)) : null;
      if (post) isi.splice(-1, 0, { ...akhir, text: `[Postingan yang dikomentari] ${post.caption.slice(0, 800)}`, img: post.img });
      const b: Balasan = sudah >= MAKS_PER_CHAT ? { pesan: [], perluOs: true, alasan: "Chat panjang, bot berhenti." } : await tulisBalasan(isi, now, a, undefined, komentar).catch((e) => (console.error("[bot-malam]", e), { pesan: [], perluOs: true, alasan: `Bot error: ${e instanceof Error ? e.message.slice(0, 120) : e}` }));
      for (const p of komentar ? b.pesan.slice(0, 1) : b.pesan) {
        await tidur(Math.min(9000, 1500 + p.length * 70)); // jeda "mengetik"
        const r = await kirimKeThread(BOT_ID, t, p, null);
        catatLog(`${t.name ?? t.contactId}: ${r.ok ? `terkirim "${p.slice(0, 60)}"` : `GAGAL kirim — ${r.message}`}`);
        if (!r.ok) { console.error("[bot-malam] kirim", t.id, r.message); break; }
      }
      if (!b.pesan.length) catatLog(`${t.name ?? t.contactId}: tidak dibalas${b.alasan ? ` (${b.alasan})` : ""}`);
      if (b.perluOs) {
        await tandaiOs(`t:${t.id}`, b.alasan, now);
        await prisma.inboxThread.update({ where: { id: t.id }, data: { unread: { increment: 1 } } }); // tetap tebal di Inbox untuk OS
      }
    }
    if (!komentar) await botMp(now, a);
  } finally {
    jalan = false;
  }
}

async function tandaiOs(key: string, alasan: string, now: Date) {
  const note = await prisma.inboxNote.findUnique({ where: { key } });
  const baris = `🌙 Bot malam (${now.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}): perlu OS — ${alasan || "cek chat"}`;
  await prisma.inboxNote.upsert({ where: { key }, create: { key, teks: baris, updatedBy: BOT_ID }, update: { teks: `${baris}\n${note?.teks ?? ""}`.trim(), updatedBy: BOT_ID } });
}

// ===== Shopee / Tokopedia =====

const MP = ["SHOPEE", "TOKOPEDIA"] as const;
type Toko = Awaited<ReturnType<typeof fresh>>;
async function tokoMp(platform: (typeof MP)[number]): Promise<Toko | null> {
  const shop = await activeShop(platform);
  return shop && shop.shopId !== DEMO ? fresh(shop) : null;
}
const pesanMp = (platform: (typeof MP)[number], s: Toko, convId: string) =>
  platform === "SHOPEE" ? shopeeMessages(s.accessToken, s.shopId, convId) : tiktokMessages(s.accessToken, s.cipher ?? "", convId, { baca: false, n: 10 });
const teksMp = (m: MpMsg) => (m.card ? `[${m.card.title}] ${m.card.body}`.trim() : m.image && !m.text ? "[Foto]" : m.text);

// waktu kirim balasan bot per chat MP (pesan "mine" lain = diketik OS). ponytail: hilang saat server restart → bot anggap OS aktif ≤15 mnt, aman.
const kirimanBot = new Map<string, number[]>();

async function botMp(now: Date, a: AturBot) {
  for (const platform of MP) {
    try {
      const s = await tokoMp(platform);
      if (!s) continue;
      const convs = platform === "SHOPEE" ? await shopeeConversations(s.accessToken, s.shopId) : await tiktokConversations(s.accessToken, s.cipher ?? "");
      let n = 0;
      for (const c of convs) {
        if (n >= 5) break;
        if (!c.at || c.at < now.getTime() - 3 * 3600_000 || c.at > now.getTime() - 40_000) continue;
        const key = `${platform}:${c.id}`;
        const ms = (await pesanMp(platform, s, c.id)).filter((m) => !m.system && !m.bot);
        const akhir = ms.at(-1);
        if (!akhir || akhir.mine || akhir.at > now.getTime() - 40_000) continue;
        const bot = kirimanBot.get(key) ?? [];
        const olehOs = (m: MpMsg) => m.mine && !bot.some((t) => Math.abs(t - m.at) < 120_000);
        if (ms.some((m) => olehOs(m) && m.at > now.getTime() - 15 * 60_000)) continue; // OS masih aktif di chat ini
        const log = `bot:${key}:${akhir.id}`;
        if (await prisma.pushLog.findUnique({ where: { key: log } })) continue;
        await prisma.pushLog.create({ data: { key: log } });
        n++;
        // nama produk di kartu Shopee (item_id → Produk Master)
        const ids = ms.map((m) => m.itemId).filter((x): x is string => !!x);
        const nama = new Map((ids.length ? await prisma.marketplaceItem.findMany({ where: { platform, itemId: { in: ids } }, select: { itemId: true, name: true } }) : []).map((p) => [p.itemId, p.name]));
        const riwayat = ms.map((m) => ({ dir: m.mine ? "out" : "in", text: m.itemId && nama.get(m.itemId) ? `[Produk] ${nama.get(m.itemId)}` : teksMp(m), img: m.mine ? null : m.image }));
        const b: Balasan = bot.filter((t) => t > now.getTime() - 12 * 3600_000).length >= MAKS_PER_CHAT
          ? { pesan: [], perluOs: true, alasan: "Chat panjang, bot berhenti." }
          : await tulisBalasan(riwayat, now, a, platform).catch((e) => (console.error("[bot-malam]", e), { pesan: [], perluOs: true, alasan: "Bot error." }));
        for (const p of b.pesan) {
          await tidur(Math.min(9000, 1500 + p.length * 70));
          try {
            if (platform === "SHOPEE") await shopeeSendText(s.accessToken, s.shopId, c.toId, p.slice(0, 1000));
            else await tiktokSendText(s.accessToken, s.cipher ?? "", c.id, p.slice(0, 1000));
          } catch (e) {
            console.error("[bot-malam] kirim", key, e instanceof Error ? e.message : e);
            break;
          }
          kirimanBot.set(key, [...(kirimanBot.get(key) ?? []).filter((t) => t > now.getTime() - 12 * 3600_000), Date.now()]);
          await cekKeamanan({ channel: platform, threadKey: key, dir: "out", kontak: c.toId || c.id, nama: c.name, text: p, userId: BOT_ID });
        }
        // kartu produk: SKU → listing di marketplace ini → kirim kartu (klik = halaman produk)
        if (b.kartu) {
          const it = await prisma.marketplaceItem.findFirst({ where: { platform, deletedAt: null, OR: [{ localSku: { equals: b.kartu, mode: "insensitive" } }, { sku: { equals: b.kartu, mode: "insensitive" } }] }, select: { itemId: true } });
          if (it) {
            await tidur(2000);
            try {
              if (platform === "SHOPEE") await shopeeSendItem(s.accessToken, s.shopId, c.toId, it.itemId);
              else await tiktokSend(s.accessToken, s.cipher ?? "", c.id, "PRODUCT_CARD", { product_id: it.itemId });
              kirimanBot.set(key, [...(kirimanBot.get(key) ?? []), Date.now()]);
            } catch (e) {
              console.error("[bot-malam] kartu", key, e instanceof Error ? e.message : e);
            }
          }
        }
        if (b.perluOs) await tandaiOs(key, b.alasan, now);
      }
    } catch (e) {
      console.error("[bot-malam]", platform, e instanceof Error ? e.message : e);
    }
  }
}

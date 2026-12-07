"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireMenu } from "@/server/auth/akses";
import { cariProduk, produk, type ProdukChat } from "@/server/inbox-satu";
import { sendChat, sendChatCard } from "@/server/actions/marketplace-chat";
import { kirimKeThread, type Media } from "@/server/inbox-kirim";
import { makeKey, putObject } from "@/server/storage";
import { cekKeamanan } from "@/server/keamanan-chat";
import { normPhone } from "@/lib/pos-rules";

const FOTO = ["image/jpeg", "image/png"];
const base = () => (process.env.APP_URL || "https://tirtonichub.com").replace(/\/$/, "");

/** Balas chat dari Inbox (FormData: threadId, text, dm=1, foto). */
export async function balasChat(fd: FormData): Promise<{ ok: boolean; message?: string }> {
  const ctx = await requireMenu("inbox");
  const threadId = String(fd.get("threadId") ?? "");
  const text = String(fd.get("text") ?? "").trim();
  const dm = fd.get("dm") === "1";
  const file = fd.get("foto");
  const foto = file instanceof File && file.size ? file : null;
  if (!text && !foto) return { ok: false, message: "Pesan kosong." };
  if (text.length > 4000) return { ok: false, message: "Pesan terlalu panjang (maks 4000 huruf)." };
  if (foto && (!FOTO.includes(foto.type) || foto.size > 8_000_000)) return { ok: false, message: "Foto harus JPG/PNG, maks 8 MB." };
  const t = await prisma.inboxThread.findUnique({ where: { id: threadId } });
  if (!t) return { ok: false, message: "Chat tidak ditemukan." };
  // Balas (kutip) pesan tertentu: hanya WA, pesan di chat yang sama & punya id WA
  const rid = String(fd.get("replyTo") ?? "");
  const replyTo = rid && t.channel === "WA" ? (await prisma.inboxMessage.findFirst({ where: { id: rid, threadId: t.id }, select: { metaId: true } }))?.metaId ?? undefined : undefined;

  let media: Media | null = null;
  if (foto) {
    const buf = Buffer.from(await foto.arrayBuffer());
    const key = makeKey("inbox", foto.type === "image/png" ? "png" : "jpg");
    await putObject(key, buf, foto.type);
    media = { url: `${base()}/api/file?key=${encodeURIComponent(key)}`, file: { buf, name: foto.name || "foto.jpg", type: foto.type } };
  }
  const r = await kirimKeThread(ctx.userId, t, text, media, dm, replyTo);
  await cekKeamanan({ channel: t.channel, threadKey: `t:${t.id}`, dir: "out", accountId: t.accountId, kontak: t.contactId, nama: t.name, text, userId: ctx.userId });
  revalidatePath("/channel/inbox");
  return r;
}

/** Pilihan chat tujuan "Teruskan": WA / DM IG / Messenger, cari nama atau nomor. */
export async function cariChatTujuan(q: string): Promise<{ id: string; name: string; sub: string }[]> {
  await requireMenu("inbox");
  const k = q.trim().slice(0, 60);
  const rows = await prisma.inboxThread.findMany({
    where: { channel: { in: ["WA", "IG", "FB"] }, ...(k ? { OR: [{ name: { contains: k, mode: "insensitive" } }, { contactId: { contains: k.replace(/^0/, "62") } }] } : {}) },
    orderBy: { lastAt: "desc" },
    take: 20,
    select: { id: true, name: true, contactId: true, channel: true },
  });
  return rows.map((r) => ({ id: r.id, name: r.name || r.contactId, sub: `${r.channel === "WA" ? "WhatsApp" : r.channel === "IG" ? "Instagram" : "Messenger"} · ${r.contactId}` }));
}

/** Teruskan 1 pesan (teks + foto) ke chat lain. Dikirim dari nomor/akun chat tujuan. */
export async function teruskanPesan(msgId: string, keThreadId: string): Promise<{ ok: boolean; message?: string }> {
  const ctx = await requireMenu("inbox");
  const [m, t] = await Promise.all([
    prisma.inboxMessage.findUnique({ where: { id: msgId }, select: { text: true, mediaUrl: true } }),
    prisma.inboxThread.findUnique({ where: { id: keThreadId } }),
  ]);
  if (!m || !t) return { ok: false, message: "Pesan atau chat tujuan tidak ditemukan." };
  if (t.channel === "IGK") return { ok: false, message: "Tidak bisa meneruskan ke komentar." };
  // buang label tampilan ("[DM] ", "[Auto DM] ", "[Foto]") supaya pelanggan menerima isi aslinya
  const text = m.text.replace(/^\[(DM|Auto DM|Balasan komentar)\] /, "").replace(/^\[Foto\]$/, "");
  if (!text && !m.mediaUrl) return { ok: false, message: "Pesan kosong." };
  const r = await kirimKeThread(ctx.userId, t, text, m.mediaUrl ? { url: m.mediaUrl } : null);
  if (r.ok) await cekKeamanan({ channel: t.channel, threadKey: `t:${t.id}`, dir: "out", accountId: t.accountId, kontak: t.contactId, nama: t.name, text, userId: ctx.userId });
  revalidatePath("/channel/inbox");
  return r;
}

const rupiah = (n: number) => "Rp" + new Intl.NumberFormat("id-ID").format(n);

/** Cari produk untuk dikirim di chat (harga sesuai kanal). */
export async function cariProdukInbox(q: string, kanal: string): Promise<ProdukChat[]> {
  await requireMenu("inbox");
  return cariProduk(q.slice(0, 80), kanal);
}

/** Kirim produk ke chat. target = "t:<threadId>" atau "SHOPEE:<convId>" / "TOKOPEDIA:<convId>". aksi: foto | harga | link.
 *  Setiap kiriman sukses dicatat di InboxKirim (halaman Inquiry di Studio). nama = nama kontak (pembeli marketplace). */
export async function kirimProduk(target: string, toId: string, key: string, aksi: "foto" | "harga" | "link", nama?: string): Promise<{ ok: boolean; message?: string }> {
  const ctx = await requireMenu("inbox");
  const [kanalRaw, id] = [target.slice(0, target.indexOf(":")), target.slice(target.indexOf(":") + 1)];
  const mp = kanalRaw === "SHOPEE" || kanalRaw === "TOKOPEDIA" ? kanalRaw : null;
  const p = await produk(key, mp ?? "WEB");
  if (!p) return { ok: false, message: "Produk tidak ditemukan." };
  const harga = `${p.name}\nHarga: ${rupiah(p.price)}${mp ? ` (harga ${mp === "SHOPEE" ? "Shopee" : "Tokopedia"})` : ""}`; // stok tidak dikirim ke pelanggan (tetap tampil di pemilih produk)
  const catat = (kanal: string, phone: string | null, nm: string | null) =>
    prisma.inboxKirim.create({ data: { userId: ctx.userId, kanal, target, phone, nama: nm?.slice(0, 120) || null, sku: key, produk: p.name, harga: p.price, aksi } }).catch(() => null);

  if (mp) {
    const r = mp === "TOKOPEDIA" && aksi !== "harga" && p.tokpedId
      ? await sendChatCard(mp, id, "PRODUCT_CARD", p.tokpedId)
      : await sendChat(mp, id, toId, aksi === "link" && mp === "SHOPEE" && p.shopeeUrl ? `${p.name}\n${p.shopeeUrl}` : harga);
    if (r.ok) await catat(mp, null, nama ?? null);
    return r;
  }
  const t = await prisma.inboxThread.findUnique({ where: { id } });
  if (!t) return { ok: false, message: "Chat tidak ditemukan." };
  let r: { ok: boolean; message?: string } = { ok: true };
  if (aksi === "foto") {
    if (!p.fotos.length) return { ok: false, message: "Produk ini belum punya foto." };
    for (const url of p.fotos) {
      r = await kirimKeThread(ctx.userId, t, "", { url });
      if (!r.ok) break;
    }
    if (r.ok) r = await kirimKeThread(ctx.userId, t, harga, null);
  } else if (aksi === "harga") r = await kirimKeThread(ctx.userId, t, harga, null);
  else if (p.shopeeUrl) r = await kirimKeThread(ctx.userId, t, `Ini link ${p.name} kak:\n${p.shopeeUrl}`, null);
  else return { ok: false, message: "Link produk belum ada (produk belum tayang di Shopee)." };
  // WA: nomor dari contactId (GOWA "62xx@s.whatsapp.net"; @lid bukan nomor)
  if (r.ok) await catat(t.channel, t.channel === "WA" && !t.contactId.includes("@lid") ? normPhone(t.contactId.split("@")[0]) : null, t.name);
  revalidatePath("/channel/inbox");
  return r;
}

/** Catatan admin per chat (key = "t:<threadId>" / "SHOPEE:<convId>" / "TOKOPEDIA:<convId>"). */
export async function simpanCatatan(key: string, teks: string): Promise<void> {
  const ctx = await requireMenu("inbox");
  if (!/^(t|SHOPEE|TOKOPEDIA):.+/.test(key)) return;
  const isi = teks.trim().slice(0, 2000);
  if (isi) await prisma.inboxNote.upsert({ where: { key }, create: { key, teks: isi, updatedBy: ctx.userId }, update: { teks: isi, updatedBy: ctx.userId } });
  else await prisma.inboxNote.deleteMany({ where: { key } });
  revalidatePath("/channel/inbox");
}

/** Tombol "Selesai": chat tidak perlu dibalas → keluar dari Belum dibalas sampai pelanggan kirim pesan baru. */
export async function tandaiSelesai(fd: FormData): Promise<void> {
  const ctx = await requireMenu("inbox");
  const key = String(fd.get("key") ?? "");
  if (!/^(t|SHOPEE|TOKOPEDIA):.+/.test(key)) return;
  const at = new Date();
  await prisma.inboxSelesai.upsert({ where: { key }, create: { key, at, userId: ctx.userId }, update: { at, userId: ctx.userId } });
  if (key.startsWith("t:")) await prisma.inboxThread.updateMany({ where: { id: key.slice(2) }, data: { unread: 0 } });
  revalidatePath("/channel/inbox");
}

export async function tandaiDibaca(threadId: string): Promise<void> {
  await requireMenu("inbox");
  await prisma.inboxThread.updateMany({ where: { id: threadId, unread: { gt: 0 } }, data: { unread: 0 } });
}

// --- Template balasan & Auto DM komentar (halaman Inbox → Otomatis) ---
export async function simpanTemplate(fd: FormData): Promise<void> {
  await requireMenu("inbox");
  const judul = String(fd.get("judul") ?? "").trim();
  const teks = String(fd.get("teks") ?? "").trim();
  if (judul && teks) await prisma.inboxTemplate.create({ data: { judul: judul.slice(0, 60), teks: teks.slice(0, 2000) } });
  revalidatePath("/channel/inbox", "layout");
}

export async function hapusTemplate(fd: FormData): Promise<void> {
  await requireMenu("inbox");
  await prisma.inboxTemplate.deleteMany({ where: { id: String(fd.get("id")) } });
  revalidatePath("/channel/inbox", "layout");
}

export async function simpanAuto(fd: FormData): Promise<void> {
  await requireMenu("inbox");
  const keyword = String(fd.get("keyword") ?? "").trim();
  const balasan = String(fd.get("balasan") ?? "").trim();
  if (keyword && balasan) await prisma.inboxAuto.create({ data: { keyword: keyword.slice(0, 200), balasan: balasan.slice(0, 1000) } });
  revalidatePath("/channel/inbox", "layout");
}

export async function aturAuto(fd: FormData): Promise<void> {
  await requireMenu("inbox");
  const id = String(fd.get("id"));
  if (fd.get("hapus")) await prisma.inboxAuto.deleteMany({ where: { id } });
  else await prisma.inboxAuto.updateMany({ where: { id }, data: { aktif: fd.get("aktif") === "1" } });
  revalidatePath("/channel/inbox", "layout");
}

// ---------- Buat Pesanan dari chat (tirtonic.com/o/{kode}) ----------

export type ProdukWeb = { productId: string; variantId: string | null; nama: string; varian: string | null; harga: number; stok: number; gambar: string | null };

/** Cari produk web (nama/SKU) + varian & stok web (hasil sinkron). Harga final tetap dihitung tirtonic.com. */
export async function cariProdukWeb(q: string): Promise<ProdukWeb[]> {
  await requireMenu("inbox");
  const k = q.trim();
  if (k.length < 2) return [];
  const rows = await prisma.marketplaceItem.findMany({
    where: { platform: "WEBSITE", deletedAt: null, OR: ["name", "localName", "sku", "localSku", "variant"].map((f) => ({ [f]: { contains: k, mode: "insensitive" as const } })) },
    orderBy: [{ name: "asc" }, { variant: "asc" }],
    take: 40,
    select: { itemId: true, modelId: true, name: true, variant: true, price: true, stock: true, image: true },
  });
  return rows.map((r) => ({ productId: r.itemId, variantId: r.modelId || null, nama: r.name, varian: r.variant, harga: r.price, stok: r.stock, gambar: r.image }));
}

/** Data awal panel: nama & nomor dari kontak + riwayat pesanan nomor itu (semua kanal). */
export async function infoPesananChat(threadId: string) {
  await requireMenu("inbox");
  const t = await prisma.inboxThread.findUnique({ where: { id: threadId } });
  if (!t) return null;
  const hp = t.channel === "WA" && !t.contactId.includes("@lid") ? normPhone(t.contactId.split("@")[0]) ?? "" : "";
  const ekor = hp.replace(/\D/g, "").slice(-9);
  const riwayat = ekor.length >= 8
    ? await prisma.marketplaceOrder.findMany({ where: { phone: { contains: ekor } }, orderBy: { orderedAt: "desc" }, take: 5, select: { platform: true, orderSn: true, status: true, total: true, orderedAt: true } })
    : [];
  return { nama: t.name ?? "", telepon: hp, riwayat };
}

/** Kirim Link: buat pesanan di tirtonic.com (stok dicadangkan 24 jam) + kirim pesan link ke chat ini. */
export async function buatPesananChat(input: {
  threadId: string; nama: string; telepon: string; catatan: string;
  items: { productId: string; variantId: string | null; qty: number; catatanSenar: string }[];
}): Promise<{ ok: boolean; message?: string; url?: string }> {
  const ctx = await requireMenu("inbox");
  const t = await prisma.inboxThread.findUnique({ where: { id: input.threadId } });
  if (!t) return { ok: false, message: "Percakapan tidak ditemukan." };
  const items = input.items.filter((i) => i.productId && i.qty > 0).map((i) => ({ ...i, qty: Math.min(99, Math.floor(i.qty)) }));
  if (!items.length) return { ok: false, message: "Pilih minimal 1 produk." };
  const telepon = normPhone(input.telepon) ?? "";
  if (!input.nama.trim() || !telepon) return { ok: false, message: "Nama & nomor HP pelanggan wajib." };
  const { webBuatChat } = await import("@/server/marketplace/website");
  let r: Awaited<ReturnType<typeof webBuatChat>>;
  try {
    r = await webBuatChat({ nama: input.nama.trim(), telepon, hubThread: `t:${t.id}`, catatan: input.catatan.trim() || null, items });
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "tirtonic.com tidak menjawab." };
  }
  const { teksPesan } = await import("@/server/chat-order");
  await prisma.pushLog.create({ data: { key: `chat:${r.kode}:link` } }).catch(() => null);
  const k = await kirimKeThread(ctx.userId, t, `[Otomatis] ${teksPesan("link", { url: r.url } as Parameters<typeof teksPesan>[1])}`, null);
  revalidatePath("/channel/inbox");
  return k.ok
    ? { ok: true, message: `Link ${r.invoice} terkirim.`, url: r.url }
    : { ok: true, message: `Pesanan ${r.invoice} dibuat, tapi pesan gagal terkirim (${k.message}). Salin link manual.`, url: r.url };
}

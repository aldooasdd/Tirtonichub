// Kirim pesan ke 1 percakapan Inbox (WA GOWA / Meta WA-IG-FB) + simpan di riwayat.
// Modul server biasa (bukan "use server") — dipakai aksi Inbox & pesan otomatis pesanan chat.
import { prisma } from "@/server/db";
import { kirimMeta } from "@/server/meta-inbox";
import { kirimGowa } from "@/server/gowa-inbox";

export type Thread = { id: string; channel: string; accountId: string; contactId: string };
export type Media = { url: string; file?: { buf: Buffer; name: string; type: string } };

/** Kirim ke 1 chat WA/IG/FB + simpan di riwayat. Pesan tersimpan dengan id Meta/GOWA, jadi echo webhook tidak dobel. */
export async function kirimKeThread(userId: string | null, t: Thread, text: string, media: Media | null, dm = false, replyTo?: string): Promise<{ ok: boolean; message?: string }> {
  // komentar IG: balas komentar terakhir pelanggan di chat ini
  const commentId = t.channel === "IGK" ? (await prisma.inboxMessage.findFirst({ where: { threadId: t.id, dir: "in", metaId: { startsWith: "c:" } }, orderBy: { at: "desc" }, select: { metaId: true } }))?.metaId?.slice(2) : undefined;
  let file = media?.file;
  if (media && !file && t.accountId.startsWith("gowa:")) {
    // foto produk (URL CDN dari database) → GOWA butuh file
    const r = await fetch(media.url, { signal: AbortSignal.timeout(20000) }).catch(() => null);
    if (!r?.ok) return { ok: false, message: "Foto produk tidak bisa diunduh." };
    file = { buf: Buffer.from(await r.arrayBuffer()), name: "produk.jpg", type: r.headers.get("content-type") || "image/jpeg" };
  }
  const r = t.accountId.startsWith("gowa:")
    ? await kirimGowa(t.accountId.slice(5), t.contactId, text, file, replyTo?.replace(/^gowa:/, ""))
    : media && text && t.channel !== "IGK"
      ? // IG/FB: foto & teks dikirim sebagai 2 pesan
        await kirimMeta(t.channel, t.accountId, t.contactId, "", { foto: media.url }).then(async (a) => (a.ok ? kirimMeta(t.channel, t.accountId, t.contactId, text) : a))
      : await kirimMeta(t.channel, t.accountId, t.contactId, text, { foto: media?.url, commentId, dm, replyTo });
  const label = `${t.channel === "IGK" ? (dm ? "[DM] " : "[Balasan komentar] ") : ""}${text || "[Foto]"}`;
  await prisma.inboxMessage.create({ data: { threadId: t.id, dir: "out", text: label, mediaUrl: media?.url ?? null, userId, metaId: r.ok ? r.id : null, error: r.ok ? null : r.error, replyTo: replyTo ?? null } });
  if (r.ok) await prisma.inboxThread.update({ where: { id: t.id }, data: { lastText: label, lastAt: new Date(), unread: 0 } });
  return r.ok ? { ok: true } : { ok: false, message: `Gagal terkirim: ${r.error}` };
}


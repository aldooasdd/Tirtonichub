// Nota pesanan online (Shopee/Tokopedia/website) dicetak di POS cabang penyiap.
// Alur: notifikasi pertama pesanan di grup WA online order → admin reply "jogja"/"solo"/"semarang"
// → MarketplaceOrder.branchId diisi → tombol "Nota online" di POS cabang itu.
// Pesan grup ↔ pesanan dicatat di PushLog: "grupmsg:<id pesan GOWA>:<platform>:<orderSn>".
import { prisma } from "@/server/db";
import { gowaText } from "@/server/wa";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- payload webhook GOWA (beda antar versi)

/** Catat id pesan notifikasi grup supaya reply admin bisa dicocokkan ke pesanan. */
export async function catatPesanGrup(id: string | null, platform: string, orderSn: string) {
  if (!id || id === "ok") return;
  await prisma.pushLog.create({ data: { key: `grupmsg:${id}:${platform}:${orderSn}` } }).catch(() => null);
}

/** Webhook GOWA → reply di grup: { chat, rep (id pesan yang di-reply), text }. null = bukan reply grup. */
export function parseReplyGrup(p: Any): { chat: string; rep: string; text: string; id?: string } | null {
  if (p?.event && p.event !== "message") return null;
  const x: Any = p?.payload ?? p;
  // format lama: from = "628…@s.whatsapp.net in 1203…@g.us"; from_me tidak disaring (admin bisa reply dari nomor yang sama)
  const chat = String(x.chat_id ?? x.from ?? "").match(/[\w.-]+@g\.us/)?.[0];
  if (!chat) return null;
  const rep = x.message?.replied_id ?? x.replied_id ?? x.replied_to_id ?? x.quoted_message_id ?? x.context?.quoted_message_id;
  const text = String(x.message?.text ?? x.body ?? (typeof x.text === "string" ? x.text : "")).trim();
  const id = x.message?.id ?? x.id;
  return rep && text ? { chat, rep: String(rep), text, ...(id ? { id: String(id) } : {}) } : null;
}

/** Balasan admin ("jogja", "dari jogja", "Jogja ya") → cabang yang kata kuncinya ada di teks (tepat satu). */
export function cocokCabang<B extends { name: string }>(text: string, branches: B[]): B | null {
  const norm = (t: string) => t.toLowerCase().replace(/yogyakarta|jogjakarta|yogya|jogya/g, "jogja").replace(/[^a-z ]/g, " ");
  const kata = norm(text).split(/\s+/).filter(Boolean);
  if (!kata.length || kata.length > 5) return null;
  const kunci = (n: string) => norm(n).replace(/\b(tirtonic|tennis|store|cabang)\b/g, " ").split(/\s+/).filter(Boolean);
  const hit = branches.filter((b) => { const k = kunci(b.name); return k.length > 0 && k.every((w) => kata.includes(w)); });
  return hit.length === 1 ? hit[0] : null;
}

// ponytail: cabang yang belum ikut nota online; hapus dari regex saat Semarang siap.
const NONAKTIF = /semarang|office|kantor|gudang/i; // office/gudang bukan toko
const NAMA: Record<string, string> = { SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia", WEBSITE: "Website" };

/** Reply admin di grup → tetapkan cabang pesanan. true = ditangani. */
export async function balasanGrup(p: Any): Promise<boolean> {
  const r = parseReplyGrup(p);
  if (!r) return false;
  const log = await prisma.pushLog.findFirst({ where: { key: { startsWith: `grupmsg:${r.rep}:` } } });
  if (!log) return false;
  const [platform, ...sn] = log.key.slice(`grupmsg:${r.rep}:`.length).split(":");
  const orderSn = sn.join(":");
  const branches = (await prisma.branch.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } })).filter((b) => !NONAKTIF.test(b.name));
  const cabang = cocokCabang(r.text, branches);
  if (!cabang) {
    // reply ke notifikasi pesanan tapi cabang tidak dikenal (mis. Semarang belum ada di Hub) → beri tahu pilihan yang ada
    await gowaText(r.chat, `Cabang tidak dikenali. Untuk cetak nota, reply notifikasi pesanan dengan nama cabang: ${branches.map((b) => b.name.replace(/^Tirtonic\s+(Cabang\s+)?/i, "").toLowerCase()).join(" / ")}`, r.id).catch(() => null);
    return true;
  }
  const n = await prisma.marketplaceOrder.updateMany({ where: { platform, orderSn }, data: { branchId: cabang.id, notaAt: null } });
  if (n.count)
    await gowaText(r.chat, `✅ ${NAMA[platform] ?? platform} ${orderSn} disiapkan *${cabang.name}*.\nSilakan cetak nota di POS ${cabang.name} (tombol *Nota online*).`, r.id).catch(() => null);
  return n.count > 0;
}

// Pesanan dari chat: Inbox → link tirtonic.com/o/{kode} → transfer kode unik → Cek Transfer (Finance) → kirim.
// Mesin order ada di tirtonic.com; Hub mengirim pesan otomatis ke percakapan asal (Inbox) per status + WA cek ke Direksi Yupi.
import { prisma } from "@/server/db";
import { sendGowa } from "@/server/wa";
import { kirimKeThread } from "@/server/inbox-kirim";
import { webChatOrders, websiteReady, type WebChatOrder } from "@/server/marketplace/website";

const rp = (n: number) => "Rp" + n.toLocaleString("id-ID");
const WEB = () => (process.env.TIRTONIC_WEB_URL || "https://www.tirtonic.com").replace(/\/$/, "");
const jamWib = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }) + " WIB" : "-";
const ambil = (o: Pick<WebChatOrder, "alamat">) => o.alamat.startsWith("AMBIL DI TOKO");
const cabangDari = (o: Pick<WebChatOrder, "alamat">) => o.alamat.replace(/^AMBIL DI TOKO - Cabang\s*/i, "") || "-";

export type JenisPesan = "link" | "ingat6" | "ingat20" | "dibayar" | "siap" | "resi" | "diterima" | "kedaluwarsa" | "ditolak";

/** Isi pesan otomatis per status (tabel brief). */
export function teksPesan(j: JenisPesan, o: Pick<WebChatOrder, "url" | "expiresAt" | "invoice" | "total" | "kurir" | "resi" | "alamat" | "catatanCek" | "telepon">): string {
  switch (j) {
    case "link": return `Kak, pesanan sudah kami siapkan. Silakan lengkapi alamat dan bayar di sini: ${o.url}\nBerlaku 24 jam.`;
    case "ingat6":
    case "ingat20": return `Pesanan Kakak masih menunggu pembayaran. Stok kami simpan sampai ${jamWib(o.expiresAt)}: ${o.url}`;
    case "dibayar": return `Pembayaran ${o.invoice} sebesar ${rp(o.total)} sudah kami terima. Pesanan sedang kami siapkan.`;
    case "siap": return `Pesanan Kakak (${o.invoice}) siap diambil di Tirtonic ${cabangDari(o)}.`;
    case "resi": return `Pesanan Kakak sudah dikirim via ${o.kurir.replace(/\s*\(Gratis Ongkir\)/, "")}, resi ${o.resi}. Lacak di: ${o.url}`;
    case "diterima": return `Terima kasih sudah belanja di Tirtonic. Boleh minta ulasannya di sini: ${WEB()}/riwayat/${o.telepon.replace(/\D/g, "")}`;
    case "kedaluwarsa": return "Link pesanan sudah kedaluwarsa. Balas chat ini kalau Kakak masih ingin melanjutkan.";
    case "ditolak": return `Transfer untuk pesanan ${o.invoice} belum bisa kami verifikasi${o.catatanCek ? ` (${o.catatanCek})` : ""}. Mohon cek lagi atau unggah ulang bukti di: ${o.url}`;
  }
}

/** Kirim pesan otomatis ke percakapan asal, sekali per pesanan+jenis (PushLog). true = baru dikirim/dicoba. */
export async function kirimOtomatis(o: WebChatOrder, j: JenisPesan): Promise<boolean> {
  const key = `chat:${o.kode}:${j}`;
  try {
    await prisma.pushLog.create({ data: { key } });
  } catch {
    return false; // sudah pernah
  }
  const id = o.hubThread?.startsWith("t:") ? o.hubThread.slice(2) : null;
  const t = id ? await prisma.inboxThread.findUnique({ where: { id } }) : null;
  if (!t) {
    console.error(`[chat-order] ${o.invoice}: percakapan Inbox tidak ditemukan, pesan ${j} tidak terkirim`);
    return true;
  }
  // Gagal (mis. di luar 24 jam Meta) tercatat di riwayat percakapan dengan tanda Gagal — tidak diulang.
  await kirimKeThread(null, t, `[Otomatis] ${teksPesan(j, o)}`, null).catch((e) => console.error("[chat-order] kirim", j, e));
  return true;
}

/** Nomor WA Direksi Yupi (verifikasi transfer). Bukan Ridho. */
async function nomorYupi(): Promise<string | null> {
  const u = await prisma.user.findFirst({
    where: {
      isActive: true,
      roles: { some: { role: { code: "BOSS" } } },
      OR: [{ fullName: { startsWith: "yupi", mode: "insensitive" } }, { nickname: { startsWith: "yupi", mode: "insensitive" } }],
    },
    select: { waNumber: true },
  });
  return u?.waNumber || process.env.CEK_TRANSFER_WA || null;
}

async function kabariCek(o: WebChatOrder) {
  try {
    await prisma.pushLog.create({ data: { key: `chat:${o.kode}:cek` } });
  } catch {
    return;
  }
  const no = await nomorYupi();
  if (!no) return console.error("[chat-order] nomor Direksi Yupi tidak ditemukan (CEK_TRANSFER_WA)");
  const base = (process.env.APP_URL || "https://tirtonichub.com").replace(/\/$/, "");
  await sendGowa(no, `🧾 Perlu cek transfer\n${o.invoice} · ${o.nama}\nTotal ${rp(o.total)} (kode unik ${o.kodeUnik})\n${o.bukti ? "Bukti sudah diunggah." : "Nominal mutasi tidak cocok."}\nCek: ${base}/channel/cek-transfer`).catch(() => false);
}

/** Penanda cek dihapus saat ditolak → bukti ulang memicu WA cek lagi. */
export const resetCek = (kode: string) => prisma.pushLog.deleteMany({ where: { key: { in: [`chat:${kode}:cek`, `chat:${kode}:ditolak`] } } });

let lastTick = 0;
/** Job per menit (pushTick), jalan tiap 5 menit: pengingat, kedaluwarsa, dibayar, siap diambil, resi, ulasan, WA cek ke Yupi. */
export async function chatOrderTick(now = new Date()) {
  if (!websiteReady() || now.getTime() - lastTick < 5 * 60_000) return;
  lastTick = now.getTime();
  // tirtonic.com belum punya fitur ini (PR web belum di-merge) → diam, coba lagi 5 menit kemudian.
  const list = await webChatOrders().catch(() => []);
  for (const o of list) {
    if (o.status === "PENDING") {
      for (const j of o.ingat) if (j !== "kedaluwarsa") await kirimOtomatis(o, j);
      if (o.statusCek === "PERLU_CEK") await kabariCek(o);
    } else if (o.status === "CANCELLED" && !o.paidAt) {
      if (o.expiresAt && new Date(o.expiresAt) <= now) await kirimOtomatis(o, "kedaluwarsa");
    } else if (o.paidAt) {
      await kirimOtomatis(o, "dibayar");
      if (ambil(o) && o.status === "PAID") await kirimOtomatis(o, "siap");
      if (o.resi && (o.status === "SHIPPED" || o.status === "DELIVERED")) await kirimOtomatis(o, "resi");
      if (o.status === "DELIVERED" && o.deliveredAt && now.getTime() - new Date(o.deliveredAt).getTime() >= 86_400_000) await kirimOtomatis(o, "diterima");
    }
  }
}

// Tugas terjadwal notifikasi Studio. Dijalankan tiap menit oleh src/instrumentation.ts (satu proses server).
import { prisma } from "@/server/db";
import { inMorningWindow, itemGroups, itemsMessage, itemsReady, morningKey, morningPushes, wibKey } from "./logic";
import { sendPush } from "./send";
import { runEditNotif } from "./edit";
import { runKatalog } from "./katalog";
import { markTick } from "./tick";
import { runBerita } from "./berita";

/** Catat barang Studio BARU (bukan stok lama) ke antrean "Barang masuk". Jangan pernah menggagalkan penyimpanan barang. */
export async function queueNewItem(item: { id: string; name: string; color?: string | null; old?: boolean }) {
  if (item.old) return;
  try {
    await prisma.pushItemQueue.create({ data: { itemId: item.id, name: [item.name, item.color].filter(Boolean).join(" ").slice(0, 200) } });
  } catch (e) {
    console.error("[push] antrean barang", e);
  }
}

const studioUsers = async () =>
  (await prisma.mediaMember.findMany({ where: { user: { isActive: true } }, select: { userId: true } })).map((m) => m.userId);

/** Notifikasi pagi: tiap anggota sekali per hari (PushLog), disusulkan bila server baru menyala sebelum 10.00 WIB. */
export async function runMorning(now = new Date()) {
  if (!inMorningWindow(now)) return;
  const day = wibKey(now);
  const members = await prisma.mediaMember.findMany({
    where: { user: { isActive: true } },
    select: { userId: true, code: true, offDays: true, user: { select: { fullName: true } } },
  });
  const done = new Set(
    (await prisma.pushLog.findMany({ where: { key: { in: members.map((m) => morningKey(day, m.userId)) } }, select: { key: true } })).map((r) => r.key),
  );
  if (members.every((m) => done.has(morningKey(day, m.userId)))) return;
  // Konten yang ditangguhkan/digabung tidak masuk pesan pagi. Diproduksi/Editing ikut untuk Deadline Ready & Terlambat upload.
  const tasks = (
    await prisma.mediaTask.findMany({
      where: {
        status: { in: ["Terdata", "Diproduksi", "Editing"] },
        OR: [{ shootPlan: { not: null, lte: day } }, { readyBy: { not: null, lte: day } }, { due: { not: null, lte: day } }],
      },
      select: {
        type: true, title: true, status: true, shootPlan: true, producer: true, talent: true, script: true,
        editor: true, readyBy: true, due: true, createdAt: true, extra: true,
      },
    })
  ).filter((t) => !(t.extra as { suspendedAt?: unknown; mergedInto?: unknown } | null)?.suspendedAt && !(t.extra as { mergedInto?: unknown } | null)?.mergedInto);
  const pushes = morningPushes(
    tasks,
    members.map((m) => ({ userId: m.userId, code: m.code, name: m.user.fullName, offDays: m.offDays })),
    now,
  );
  const byUser = new Map(pushes.map((p) => [p.userId, p]));
  for (const m of members) {
    const key = morningKey(day, m.userId);
    if (done.has(key)) continue;
    // Tandai dulu (kunci unik) baru kirim → walau dua proses jalan bersamaan, hanya satu yang mengirim.
    try {
      await prisma.pushLog.create({ data: { key } });
    } catch {
      continue;
    }
    const p = byUser.get(m.userId);
    if (p) await sendPush([p.userId], { type: "studio_pagi", title: p.title, body: p.body, url: p.url, wa: p.wa });
  }
}

/** Barang masuk: gabungkan antrean, kirim bila yang tertua sudah ≥ 2 menit. */
export async function runItems(now = new Date()) {
  const queue = await prisma.pushItemQueue.findMany({ where: { sentAt: null }, orderBy: { createdAt: "asc" } });
  if (!itemsReady(queue, now)) return;
  const r = await prisma.pushItemQueue.updateMany({ where: { id: { in: queue.map((q) => q.id) }, sentAt: null }, data: { sentAt: now } });
  if (r.count !== queue.length) return; // diambil proses lain
  // Barang yang dibuat otomatis dari "+ Konten" FlowSpace (src: konten) tidak dikirim ke WhatsApp; push & lonceng tetap.
  const items = await prisma.mediaItem.findMany({ where: { id: { in: queue.map((q) => q.itemId) } }, select: { id: true, extra: true } });
  const konten = new Set(items.filter((i) => (i.extra as { src?: unknown } | null)?.src === "konten").map((i) => i.id));
  const users = await studioUsers();
  for (const g of itemGroups(queue, konten)) await sendPush(users, { type: "studio_barang", ...itemsMessage(g.names), url: "/studio/?p=masuk" }, { wa: g.wa });
  await prisma.pushItemQueue.deleteMany({ where: { sentAt: { lt: new Date(now.getTime() - 30 * 86400_000) } } });
}

export async function pushTick(now = new Date()) {
  markTick();
  for (const job of [runMorning, runItems, runKatalog, runEditNotif, runBerita, runAutomation, runInstagram, runKalender, runAutoLabel, runChatOrder, runAudiens, runKatalogMeta, runRekamChat, runAkuntansi, runStatusWa, runBotMalam, runCaption]) {
    try {
      await job(now);
    } catch (e) {
      console.error("[push]", job.name, e);
    }
  }
}

/** Draf caption Instagram otomatis untuk kartu yang masuk Ready (AI, tidak ditunggu). */
async function runCaption(now: Date) {
  const { runCaptionAuto } = await import("@/server/media/caption-auto");
  await runCaptionAuto(now);
}

/** Bot malam: balas chat WA/IG/Messenger di jam jaga bot. Tidak ditunggu (ada jeda mengetik antar pesan). */
async function runBotMalam(now: Date) {
  const { botTick } = await import("@/server/bot-malam");
  void botTick(now).catch((e) => console.error("[bot-malam]", e));
}

/** Pesanan dari chat: pesan otomatis ke Inbox per status + WA cek transfer ke Direksi Yupi. */
async function runChatOrder(now: Date) {
  const { chatOrderTick } = await import("@/server/chat-order");
  await chatOrderTick(now);
}

/** Pesanan Shopee/Tokopedia baru → atur kirim otomatis → label PDF ke grup WA online order. */
async function runAutoLabel() {
  const { autoLabelTick } = await import("@/server/marketplace/auto-label");
  await autoLabelTick();
}

/** Chat Shopee/Tokopedia → MpChatPesan (Rekap Order Specialist), tiap 10 menit. */
async function runRekamChat(now: Date) {
  const { rekamChatMp } = await import("@/server/marketplace/chat-rekam");
  await rekamChatMp(now);
}

/** Akuntansi: semua transaksi Hub dibukukan jadi jurnal tiap malam ≥ 23.00 WIB (+ penyusutan bulan lalu). */
async function runAkuntansi(now: Date) {
  const { postingMalam } = await import("@/server/akuntansi-otomatis");
  await postingMalam(now);
}

/** Status WA harian: susun 07.30, WA paket siap 08.00, pengingat 11.00 (belum upload). */
async function runStatusWa(now: Date) {
  const { statusWaTick } = await import("@/server/status-wa");
  await statusWaTick(now);
}

/** Pembeli (web, chat, POS) → Custom Audience Meta "Pelanggan Tirtonic", sekali sehari. */
async function runAudiens(now: Date) {
  const { audiensTick } = await import("@/server/meta-capi");
  await audiensTick(now);
}

/** Feed katalog Meta: catat jumlah produk & error tiap 03.30 WIB (kartu "Katalog Meta" di Iklan → Meta). */
async function runKatalogMeta(now: Date) {
  const { katalogTick } = await import("@/server/meta-capi");
  await katalogTick(now);
}

/** Pengingat WA H-1 event kalender. */
async function runKalender(now: Date) {
  const { kalenderTick } = await import("@/server/kalender-wa");
  await kalenderTick(now);
}

/** Posting Instagram terjadwal (Channel/Media → Instagram). */
async function runInstagram(now: Date) {
  const { igTick } = await import("@/server/instagram");
  await igTick(now);
}

/** Workflow Automation (AUTOMATION_ENABLED=1); tanpa saklar ini tidak melakukan apa pun. */
async function runAutomation(now: Date) {
  const { automationTick } = await import("@/server/automation/worker");
  await automationTick(now);
}

// Keamanan chat: cek pesan → simpan ChatAlert → notifikasi diam-diam ke Boss (lonceng + web push). Tidak pernah melempar error.
import { prisma } from "@/server/db";
import { cekChat, daftarResmi } from "@/lib/keamanan-chat";
import { gowaAkun } from "@/server/gowa-inbox";
import { sendPush } from "@/server/push/send";
import { sendGowa } from "@/server/wa";

const KANAL: Record<string, string> = { IG: "DM Instagram", FB: "Messenger", SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia" };
const akunLabel = (channel: string, accountId?: string) =>
  channel === "WA" ? `WA ${(accountId?.startsWith("gowa:") ? gowaAkun().find((a) => `gowa:${a.n}` === accountId)?.label : accountId?.slice(-4)) ?? ""}`.trim() : (KANAL[channel] ?? channel);

export async function cekKeamanan(m: {
  channel: string;
  threadKey: string;
  dir: "in" | "out";
  accountId?: string;
  kontak: string;
  nama?: string | null;
  text: string;
  metaId?: string | null;
  userId?: string | null;
}): Promise<void> {
  try {
    if (!m.text || m.channel === "IGK") return; // komentar publik IG tidak dicek
    const temuan = cekChat(m.text, { dir: m.dir, kontak: m.channel === "WA" ? m.kontak : undefined, ...daftarResmi() });
    if (!temuan.length) return;
    const akun = akunLabel(m.channel, m.accountId);
    const a = await prisma.chatAlert
      .create({ data: { channel: m.channel, threadKey: m.threadKey, dir: m.dir, akun, kontak: m.kontak, nama: m.nama ?? null, text: m.text.slice(0, 4000), temuan, userId: m.userId ?? null, metaId: m.metaId ?? null } })
      .catch(() => null); // metaId dobel → sudah dilaporkan
    if (!a) return;
    const boss = await prisma.userRole.findMany({ where: { role: { code: "BOSS" }, user: { isActive: true } }, select: { userId: true } });
    const siapa = m.dir === "out" ? `Admin (${akun})` : `Pelanggan ${m.nama ?? m.kontak}`;
    await sendPush([...new Set(boss.map((b) => b.userId))], {
      type: "keamanan_chat",
      title: "⚠️ Chat mencurigakan",
      body: `${siapa}: ${temuan.map((t) => (t.jenis === "frasa" ? `"${t.nilai}"` : `${t.jenis} ${t.nilai}`)).join(", ")}`.slice(0, 200),
      url: "/admin/keamanan-chat",
    });
    await kirimWa(m.threadKey, [
      "⚠️ Chat mencurigakan",
      `Kanal: ${akun}`,
      `${m.dir === "out" ? `Pengirim: admin ${m.userId ? "(dari Tirtonichub)" : "(dari HP/app)"}` : "Pengirim: pelanggan"}`,
      `Pelanggan: ${m.nama ?? "-"} (${m.kontak})`,
      `Pesan: "${m.text.slice(0, 300)}"`,
      `Temuan: ${temuan.map((t) => `${t.jenis} ${t.nilai}`).join(", ")}`,
      `${(process.env.APP_URL || "https://tirtonichub.com").replace(/\/$/, "")}/admin/keamanan-chat`,
    ].join("\n"));
  } catch (e) {
    console.error("keamanan chat", e);
  }
}

/** WA ke KEAMANAN_WA (koma) lewat GOWA_URL (nomor yang sama dengan berita tenis pagi). Maks 1 WA per chat per 10 menit. */
async function kirimWa(threadKey: string, text: string): Promise<void> {
  const to = (process.env.KEAMANAN_WA ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!to.length) return;
  try {
    await prisma.pushLog.create({ data: { key: `aman:${threadKey}:${Math.floor(Date.now() / 600_000)}` } }); // slot 10 menit; dobel → lewati
  } catch {
    return;
  }
  for (const n of to) await sendGowa(n, text).catch(() => false);
}

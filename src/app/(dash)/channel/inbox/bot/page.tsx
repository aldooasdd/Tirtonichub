import Link from "next/link";
import { requireMenu } from "@/server/auth/akses";
import { aturBot, daftarModelOpenai, logBot } from "@/server/bot-malam";
import { simpanBot } from "@/server/actions/bot-malam";
import { LatihBot, UjiBot } from "@/components/inbox/bot-client";

const field = "w-full rounded-md border bg-background px-3 py-2 text-14";
const btn = "h-9 rounded-md border px-3 text-14 font-medium hover:bg-muted";
const JAM = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, "0")}:00`);

/** Inbox → Bot malam: balas WA / IG / Messenger otomatis saat Order Specialist tidak jaga. */
export default async function BotMalamPage() {
  await requireMenu("inbox", "view");
  const [a, models] = await Promise.all([aturBot(), daftarModelOpenai().catch(() => [] as string[])]);
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href="/channel/inbox/otomatis" className="text-14 text-muted-foreground">← Template & Auto DM</Link>
        <h1 className="text-24 font-semibold">Bot malam</h1>
        <p className="text-14 text-muted-foreground">
          Membalas chat WhatsApp, Instagram, Messenger, Shopee, dan Tokopedia di jam jaga bot (marketplace: tanpa nomor WA / link luar) dengan gaya admin Tirtonic. Komplain, retur, nego harga, dan hal yang tidak pasti ditandai &quot;perlu OS&quot; di catatan chat. Balasan bot berlabel &quot;Bot malam&quot; di Inbox.
        </p>
      </div>

      <section className="space-y-3 rounded-lg border bg-card p-4">
        <h2 className="text-16 font-semibold">1. Latih dari riwayat chat</h2>
        <p className="text-12 text-muted-foreground">
          {a.dilatih ? `Terakhir dilatih ${new Date(a.dilatih).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })} WIB dari ${a.jumlahChat} chat.` : "Belum pernah dilatih."} Mempelajari gaya bahasa admin, info toko, dan contoh percakapan dari chat WA / IG / Messenger + chat Shopee &amp; Tokopedia terbaru yang sudah dibalas admin. Hasilnya bisa diedit di bawah.
        </p>
        <LatihBot />
      </section>

      <form action={simpanBot} className="space-y-3 rounded-lg border bg-card p-4">
        <h2 className="text-16 font-semibold">2. Pengaturan</h2>
        <div className="flex flex-wrap items-end gap-3 text-14">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="aktif" value="1" defaultChecked={a.aktif} className="size-4" /> Bot aktif
          </label>
          <label className="flex items-center gap-2" title="Hanya balas komentar Instagram, 24 jam, 5 menit setelah komentar masuk. Jam mulai/selesai diabaikan; chat WA/DM/Messenger/Shopee/Tokopedia tidak dibalas.">
            <input type="checkbox" name="komentar" value="1" defaultChecked={a.komentar !== false} className="size-4" /> Hanya komentar IG (jeda 5 menit)
          </label>
          <label className="flex flex-col gap-1 text-12 text-muted-foreground">
            Mulai
            <select name="mulai" defaultValue={a.mulai} className="h-9 rounded-md border bg-background px-2 text-14">{JAM.map((j) => <option key={j}>{j}</option>)}</select>
          </label>
          <label className="flex flex-col gap-1 text-12 text-muted-foreground">
            Selesai
            <select name="selesai" defaultValue={a.selesai} className="h-9 rounded-md border bg-background px-2 text-14">{JAM.map((j) => <option key={j}>{j}</option>)}</select>
          </label>
          <span className="pb-2 text-12 text-muted-foreground">WIB</span>
          <label className="flex flex-col gap-1 text-12 text-muted-foreground">
            AI
            <select name="ai" defaultValue={a.ai} className="h-9 rounded-md border bg-background px-2 text-14">
              <option value="openai">OpenAI</option>
              <option value="claude">Claude</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-12 text-muted-foreground">
            Model OpenAI
            <select name="openaiModel" defaultValue={a.openaiModel ?? ""} className="h-9 rounded-md border bg-background px-2 text-14">
              <option value="">Otomatis (terbaru)</option>
              {[...new Set([...(a.openaiModel ? [a.openaiModel] : []), ...models])].map((m) => <option key={m}>{m}</option>)}
            </select>
          </label>
        </div>
        <label className="block space-y-1 text-12 text-muted-foreground">
          Gaya chat
          <textarea name="gaya" defaultValue={a.gaya} rows={8} className={field} />
        </label>
        <label className="block space-y-1 text-12 text-muted-foreground">
          Info toko (alamat, jam buka, ongkir, cara bayar, jasa stringing…). Bot hanya menjawab dari sini + stok/harga Produk Master.
          <textarea name="info" defaultValue={a.info} rows={8} className={field} />
        </label>
        <label className="block space-y-1 text-12 text-muted-foreground">
          Contoh percakapan
          <textarea name="contoh" defaultValue={a.contoh} rows={8} className={field} />
        </label>
        <button className={btn}>Simpan</button>
      </form>

      <section className="space-y-3 rounded-lg border bg-card p-4">
        <h2 className="text-16 font-semibold">3. Uji coba</h2>
        <p className="text-12 text-muted-foreground">Ketik sebagai pelanggan. Balasan tidak dikirim ke siapa pun. Simpan pengaturan dulu kalau habis mengedit.</p>
        <UjiBot />
      </section>
      <section className="space-y-2 rounded-lg border bg-card p-4">
        <h2 className="text-16 font-semibold">4. Log bot</h2>
        <p className="text-12 text-muted-foreground">50 kejadian terakhir sejak server terakhir dinyalakan. Muat ulang halaman untuk memperbarui.</p>
        <pre className="max-h-72 overflow-auto whitespace-pre-wrap text-12">{logBot.join("\n") || "Belum ada kejadian."}</pre>
      </section>
    </div>
  );
}

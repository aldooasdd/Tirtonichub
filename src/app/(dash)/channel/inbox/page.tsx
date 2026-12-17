import { requireMenu } from "@/server/auth/akses";
import Link from "next/link";
import { tandaiSelesai } from "@/server/actions/inbox";
import { can } from "@/server/auth/permissions";
import { prisma } from "@/server/db";
import { userNames } from "@/server/user-names";
import { isiNamaIg, tarikDmIg } from "@/server/meta-inbox";
import { cached, muatInbox, type Baris, type Sumber, type Warna } from "@/server/inbox-satu";
import { chatMessages } from "@/server/actions/marketplace-chat";
import { statusLabel } from "@/lib/channel-status";
import { sisa24, sla } from "@/lib/inbox-satu";
import { KomentarIg } from "@/components/channel/komentar-ig";
import { BuatPesanan } from "@/components/channel/buat-pesanan";
import { BlibliChat } from "@/components/channel/blibli-chat";
import { AksiPesan, Catatan, Composer, InboxLive, KeBawah, type Pesan } from "@/components/channel/inbox";

type SP = { s?: string; f?: string; q?: string; c?: string; m?: string };
const sekarang = () => Date.now();
const TZ = "Asia/Jakarta";
const jam = (ms: number) => {
  const d = new Date(ms);
  const hariIni = d.toLocaleDateString("en-CA", { timeZone: TZ }) === new Date(sekarang()).toLocaleDateString("en-CA", { timeZone: TZ });
  return d.toLocaleString("id-ID", { timeZone: TZ, ...(hariIni ? { hour: "2-digit", minute: "2-digit" } : { day: "2-digit", month: "short" }) });
};
const rupiah = (n: number) => "Rp" + new Intl.NumberFormat("id-ID").format(n);
const W: Record<Warna, { dot: string; chip: string }> = {
  emerald: { dot: "bg-emerald-500", chip: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  violet: { dot: "bg-violet-500", chip: "bg-violet-500/15 text-violet-700 dark:text-violet-300" },
  orange: { dot: "bg-orange-500", chip: "bg-orange-500/15 text-orange-700 dark:text-orange-400" },
  green: { dot: "bg-green-600", chip: "bg-green-600/15 text-green-700 dark:text-green-400" },
  pink: { dot: "bg-pink-500", chip: "bg-pink-500/15 text-pink-700 dark:text-pink-300" },
  blue: { dot: "bg-blue-500", chip: "bg-blue-500/15 text-blue-700 dark:text-blue-300" },
};
const TONE = { bad: "bg-destructive/15 text-destructive", warn: "bg-amber-500/15 text-amber-700 dark:text-amber-400", ok: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" };
const TABS = [
  ["", "Semua"],
  ["new", "Belum dibalas"],
  ["mine", "Milik saya"],
  ["order", "Ada order"],
] as const;
const GRUP = ["WHATSAPP", "MARKETPLACE", "SOSIAL"] as const;
const inisial = (n: string) => (n.replace(/[^A-Za-z0-9]/g, "").slice(0, 2) || "?").toUpperCase();

/** Inbox gabungan: WA (GOWA/Meta), DM IG, Messenger, Shopee, Tokopedia dalam satu daftar. Komentar IG di sumber Sosial Media (s=IGK, Channel saja). */
export default async function InboxPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await requireMenu("inbox", "view");
  const sp = await searchParams;
  await isiNamaIg(); // chat IG lama yang belum punya nama
  if (!sp.s || sp.s === "IG") tarikDmIg(); // riwayat DM IG lama (jalan di belakang, maks tiap 30 menit)
  const { sumber, baris, errors } = await muatInbox(ctx.userId, sp.s);
  const now = sekarang();
  const src = new Map(sumber.map((s) => [s.id, s]));
  const warna = (b: { src: string }) => W[src.get(b.src)?.warna ?? "emerald"];
  const q = (sp.q ?? "").trim().toLowerCase();
  const list = baris.filter(
    (b) =>
      (!sp.s || b.src === sp.s) &&
      (sp.f !== "new" || b.perluBalas) &&
      (sp.f !== "mine" || b.mine) &&
      (sp.f !== "order" || !!b.order) &&
      (!q || `${b.name} ${b.contact} ${b.lastText}`.toLowerCase().includes(q)),
  );
  const href = (o: Partial<SP>) => {
    const p = new URLSearchParams(Object.entries({ s: sp.s, f: sp.f, q: sp.q, c: sp.c, ...o }).filter((e): e is [string, string] => !!e[1]));
    return `/channel/inbox${p.size ? `?${p}` : ""}`;
  };
  const belum = (id?: string) => baris.filter((b) => b.perluBalas && (!id || b.src === id)).length;
  const aktif = sp.c ? baris.find((b) => b.key === sp.c) ?? null : null;

  // --- Chat terbuka ---
  let pesan: Pesan[] = [];
  let info = "";
  let gagal = "";
  let catatan = "";
  let order: { n: number; total: number; last: { sn: string; status: string; total: number; at: number }[] } | null = null;
  const [tpls, oldTpls] = await Promise.all([
    prisma.inboxTemplate.findMany({ orderBy: { judul: "asc" }, select: { judul: true, teks: true } }),
    prisma.chatTemplate.findMany({ orderBy: { shortcut: "asc" }, select: { shortcut: true, text: true } }),
  ]);
  const templates = [...tpls, ...oldTpls.map((t) => ({ judul: `/${t.shortcut}`, teks: t.text }))];
  if (aktif) {
    const mp = aktif.src === "SHOPEE" || aktif.src === "TOKOPEDIA" ? aktif.src : null;
    if (mp) {
      const convId = aktif.key.slice(mp.length + 1);
      const r = await cached(`mp:msg:${aktif.key}`, 10_000, () => chatMessages(mp, convId));
      if (!r.ok) gagal = r.message ?? "Pesan gagal dimuat.";
      // kartu produk: foto + nama + harga dari Produk Master (item_id listing marketplace)
      const ids = [...new Set((r.messages ?? []).map((m) => m.itemId).filter((x): x is string => !!x))];
      const produk = new Map<string, { name: string; price: number; image: string | null }>();
      for (const p of ids.length ? await prisma.marketplaceItem.findMany({ where: { platform: mp, itemId: { in: ids } }, select: { itemId: true, name: true, localName: true, price: true, image: true } }) : [])
        if (!produk.has(p.itemId) || (!produk.get(p.itemId)!.image && p.image)) produk.set(p.itemId, { name: p.localName ?? p.name, price: p.price, image: p.image });
      pesan = (r.messages ?? []).map((m) => {
        const pr = m.itemId ? produk.get(m.itemId) : undefined;
        const kartu = m.card ? `${m.card.title}\n${pr ? `${pr.name}\nRp${new Intl.NumberFormat("id-ID").format(pr.price)}` : m.card.body || `ID ${m.itemId ?? "-"}`}` : null;
        return {
        id: m.id,
        dir: m.system || m.bot ? "sys" : m.mine ? "out" : "in",
        text: kartu ?? m.text,
        img: m.image ?? pr?.image ?? null,
        at: m.at,
        by: m.bot ? "Bot" : null,
        error: null,
        };
      });
      info = `${mp === "SHOPEE" ? "Shopee" : "Tokopedia"} · jangan kirim nomor WA / link luar (aturan marketplace)`;
      const w = { platform: mp, buyer: { equals: aktif.name, mode: "insensitive" as const } };
      const [agg, last] = await Promise.all([
        prisma.marketplaceOrder.aggregate({ where: w, _count: true, _sum: { total: true } }),
        prisma.marketplaceOrder.findMany({ where: w, orderBy: { orderedAt: "desc" }, take: 3, select: { orderSn: true, status: true, total: true, orderedAt: true } }),
      ]);
      order = { n: agg._count, total: agg._sum.total ?? 0, last: last.map((o) => ({ sn: o.orderSn, status: o.status, total: o.total, at: o.orderedAt.getTime() })) };
    } else {
      const id = aktif.key.slice(2);
      const t = await prisma.inboxThread.findUnique({ where: { id } });
      const msgs = (await prisma.inboxMessage.findMany({ where: { threadId: id }, orderBy: { at: "desc" }, take: 300 })).reverse();
      const names = await userNames(msgs.map((m) => m.userId));
      // kutipan: teks pesan yang dibalas (cari di 300 pesan terakhir, cukup untuk chat aktif)
      const byMeta = new Map(msgs.filter((m) => m.metaId).map((m) => [m.metaId!, m]));
      pesan = msgs.map((m) => {
        const q = m.replyTo ? byMeta.get(m.replyTo) : undefined;
        return {
        quote: m.replyTo ? (q ? (q.text === "[Foto]" && q.mediaUrl ? "Foto" : q.text) : "Pesan sebelumnya") : null,
        quoteImg: q?.mediaUrl ?? null, // thumbnail kecil seperti WA asli
        aksi: t?.channel === "IGK" ? null : t?.channel === "WA" ? "wa" : "dm",
        id: m.id,
        dir: m.dir === "out" ? "out" : "in",
        text: m.text === "[Foto]" && m.mediaUrl ? "" : m.text,
        img: m.mediaUrl,
        at: m.at.getTime(),
        by: m.userId === "bot" ? "Bot malam" : m.userId ? names(m.userId) : m.dir === "out" ? (/^\[(Auto DM|Otomatis)\]/.test(m.text) ? "Otomatis" : "HP") : null,
        error: m.error,
        };
      });
      const lastIn = [...msgs].reverse().find((m) => m.dir === "in")?.at.getTime() ?? null;
      const sisa = sisa24(lastIn, now);
      info = t?.accountId.startsWith("gowa:")
        ? ""
        : `${t?.channel === "WA" ? "WhatsApp" : t?.channel === "IG" ? "Instagram" : "Messenger"} · balas ≤24 jam sejak pesan terakhir pelanggan · ${sisa ? `sisa ${sisa}` : "sudah lewat, Meta bisa menolak balasan"}`;
      const digit = t?.channel === "WA" ? t.contactId.replace(/\D/g, "").slice(-9) : "";
      if (digit.length >= 8) {
        const w = { phone: { endsWith: digit } };
        const [agg, last] = await Promise.all([
          prisma.marketplaceOrder.aggregate({ where: w, _count: true, _sum: { total: true } }),
          prisma.marketplaceOrder.findMany({ where: w, orderBy: { orderedAt: "desc" }, take: 3, select: { orderSn: true, status: true, total: true, orderedAt: true } }),
        ]);
        order = { n: agg._count, total: agg._sum.total ?? 0, last: last.map((o) => ({ sn: o.orderSn, status: o.status, total: o.total, at: o.orderedAt.getTime() })) };
      }
    }
    catatan = (await prisma.inboxNote.findUnique({ where: { key: aktif.key }, select: { teks: true } }))?.teks ?? "";
  }

  const railBtn = (s: Pick<Sumber, "id" | "label"> & { warna?: Warna }, n: number) => (
    <Link key={s.id || "all"} href={href({ s: s.id || undefined, c: undefined })} className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-14 ${(sp.s ?? "") === s.id ? "bg-card font-semibold shadow-sm ring-1 ring-border" : "hover:bg-card"}`}>
      <span className={`size-2 shrink-0 rounded-full ${s.warna ? W[s.warna].dot : "bg-primary"}`} />
      <span className="min-w-0 flex-1 truncate">{s.label}</span>
      <span className={`text-12 tabular-nums ${n ? "rounded-full bg-primary px-1.5 font-semibold text-primary-foreground" : "text-muted-foreground"}`}>{n}</span>
    </Link>
  );
  const canTpl = ctx.allRoles.some(can.manageChannel);
  const KOM = { id: "IGK", label: "Komentar IG", warna: "pink" as Warna };
  const komentar = canTpl && sp.s === "IGK";
  const blibli = sp.s === "BLIBLI" && src.has("BLIBLI");
  // Token chat diminta saat render (bukan setelah halaman terbuka) → chat Blibli tampil lebih cepat.
  const blibliUrl = blibli ? await import("@/server/marketplace/blibli").then((m) => m.blibliChatUrl()).catch(() => null) : null;

  return (
    <div className="space-y-3">
      <h1 className="sr-only">Inbox</h1>
      {canTpl && (
        <div className="flex justify-end">
          <Link href="/channel/inbox/otomatis" className="rounded-md border px-3 py-1.5 text-14 font-medium">Template & Auto DM</Link>
        </div>
      )}
      {errors.length > 0 && <p className="rounded-md bg-amber-500/10 px-3 py-2 text-12 text-amber-700 dark:text-amber-400">Chat marketplace: {errors.join(" · ")}</p>}
      <InboxLive markRead={aktif?.key.startsWith("t:") && aktif.unread ? aktif.key.slice(2) : null} pollMs={aktif && !aktif.key.startsWith("t:") ? 15_000 : 5000} />

      <div className="grid h-[calc(100dvh-10rem)] min-h-[460px] grid-cols-1 overflow-hidden rounded-lg border bg-card md:grid-cols-[180px_280px_minmax(0,1fr)] xl:grid-cols-[190px_300px_minmax(0,1fr)_260px]">
        {/* Sumber */}
        <nav aria-label="Sumber pesan" className="hidden min-h-0 space-y-0.5 overflow-y-auto border-r bg-muted/40 p-2 md:block">
          <p className="px-2 pt-1 pb-1 text-12 text-muted-foreground">SEMUA</p>
          {railBtn({ id: "", label: "Semua pesan" }, belum())}
          {GRUP.map((g) => {
            const xs = sumber.filter((s) => s.grup === g);
            return xs.length ? (
              <div key={g} className="space-y-0.5">
                <p className="px-2 pt-3 pb-1 text-12 text-muted-foreground">{g === "SOSIAL" ? "SOSIAL MEDIA" : g}</p>
                {xs.map((s) => railBtn(s, belum(s.id)))}
                {g === "SOSIAL" && canTpl && railBtn(KOM, 0)}
              </div>
            ) : null;
          })}
        </nav>

        {komentar && (
          <div className="min-h-0 min-w-0 overflow-y-auto p-3 md:col-span-2 xl:col-span-3">
            <div className="mb-2 flex gap-1 overflow-x-auto md:hidden">
              <Link href={href({ s: undefined, m: undefined })} className="shrink-0 rounded-md border px-2 py-1 text-12 font-medium">← Semua chat</Link>
            </div>
            <KomentarIg m={sp.m} postHref={(id) => href({ m: id })} />
          </div>
        )}
        {blibli && (
          <div className="flex min-h-0 min-w-0 flex-col md:col-span-2 xl:col-span-3">
            <div className="flex items-center gap-2 border-b px-3 py-2 text-12 text-muted-foreground">
              <Link href={href({ s: undefined })} className="font-medium text-foreground md:hidden">← Semua chat</Link>
              <span>Chat Blibli resmi (Seller Center). Balas langsung di sini; belum ikut daftar &quot;Belum dibalas&quot;.</span>
            </div>
            <div className="min-h-0 flex-1"><BlibliChat awal={blibliUrl} /></div>
          </div>
        )}
        {!komentar && !blibli && <>
        {/* Daftar chat */}
        <div className={`min-h-0 flex-col border-r ${aktif ? "hidden md:flex" : "flex"}`}>
          <form className="space-y-2 border-b p-2">
            {sp.s && <input type="hidden" name="s" value={sp.s} />}
            {sp.f && <input type="hidden" name="f" value={sp.f} />}
            <input name="q" defaultValue={sp.q} placeholder="Cari nama, nomor HP, atau isi chat" className="h-9 w-full rounded-md border bg-background px-3 text-14" />
          </form>
          <div className="flex gap-1 overflow-x-auto border-b p-2 md:hidden">
            {[{ id: "", label: "Semua" }, ...sumber, ...(canTpl ? [KOM] : [])].map((s) => (
              <Link key={s.id || "all"} href={href({ s: s.id || undefined })} className={`shrink-0 rounded-md px-2 py-1 text-12 font-medium ${(sp.s ?? "") === s.id ? "bg-primary text-primary-foreground" : "border"}`}>
                {s.label}
              </Link>
            ))}
          </div>
          <div className="flex gap-1 overflow-x-auto border-b p-2">
            {TABS.map(([k, l]) => (
              <Link key={k} href={href({ f: k || undefined })} className={`shrink-0 rounded-md px-2 py-1 text-12 font-semibold ${(sp.f ?? "") === k ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted"}`}>
                {l}
              </Link>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {list.length === 0 && <p className="p-4 text-14 text-muted-foreground">Tidak ada percakapan di filter ini.</p>}
            {list.map((b) => <Row key={b.key} b={b} on={b.key === aktif?.key} href={href({ c: b.key })} w={warna(b)} label={src.get(b.src)?.label ?? b.contact} now={now} />)}
          </div>
        </div>

        {/* Percakapan */}
        {aktif ? (
          <div className="flex min-h-0 min-w-0 flex-col">
            <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
              <Link href={href({ c: undefined })} className="text-14 text-muted-foreground md:hidden">← Kembali</Link>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{aktif.name}</p>
                <p className="truncate text-12 text-muted-foreground">{src.get(aktif.src)?.label ?? aktif.contact} · {aktif.contact}</p>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-12 font-semibold ${warna(aktif).chip}`}>{src.get(aktif.src)?.label ?? aktif.contact}</span>
              {aktif.key.startsWith("t:") && <BuatPesanan threadId={aktif.key.slice(2)} />}
              {aktif.perluBalas && (
                <form action={tandaiSelesai}>
                  <input type="hidden" name="key" value={aktif.key} />
                  <button title="Tidak perlu dibalas — keluarkan dari Belum dibalas" className="h-8 rounded-md border px-3 text-12 font-semibold hover:bg-muted">✓ Selesai</button>
                </form>
              )}
            </div>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-muted/30 p-3">
              {gagal && <p className="text-center text-12 text-destructive">{gagal}</p>}
              {pesan.map((m) =>
                m.dir === "sys" ? (
                  <p key={m.id} className="mx-auto max-w-[90%] text-center text-12 whitespace-pre-wrap text-muted-foreground">{m.by ? `${m.by}: ` : ""}{m.text}</p>
                ) : (
                  <div key={m.id} className={`flex ${m.dir === "out" ? "justify-end" : "justify-start"}`}>
                    <div className={`group relative max-w-[78%] rounded-xl px-3 py-2 text-14 whitespace-pre-wrap ${m.aksi ? "pr-8" : ""} ${m.dir === "out" ? (m.error ? "bg-destructive/10" : "bg-primary text-primary-foreground") : "border bg-background"}`}>
                      {m.img && (
                        <a href={m.img} target="_blank" rel="noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element -- foto chat (CDN Meta / marketplace / storage) */}
                          <img src={m.img} alt="" className="mb-1 max-h-60 rounded-md" />
                        </a>
                      )}
                      {m.quote && (
                        <span className={`mb-1 flex items-center gap-2 rounded-md border-l-4 px-2 py-1 text-12 ${m.dir === "out" ? "border-primary-foreground/60 bg-primary-foreground/15" : "border-primary bg-muted"}`}>
                          <span className="line-clamp-3 min-w-0 flex-1">{m.quote}</span>
                          {m.quoteImg && <img src={m.quoteImg} alt="" className="size-11 shrink-0 rounded object-cover" />}
                        </span>
                      )}
                      {m.text.split(/(https?:\/\/\S+)/).map((x, i) =>
                        i % 2 ? (
                          <a key={i} href={x} target="_blank" rel="noreferrer" className="underline">
                            {/lookaside|fbsbx|cdninstagram|fbcdn/.test(x) ? "Buka" : x.replace(/^https?:\/\/(www\.)?/, "").slice(0, 40) + (x.length > 48 ? "…" : "")}
                          </a>
                        ) : (
                          x
                        ),
                      )}
                      {m.aksi && <AksiPesan id={m.id} text={m.text || "[Foto]"} balas={m.aksi === "wa" && !m.error} kiri={m.dir === "in"} />}
                      <span className={`mt-0.5 block text-right text-[11px] ${m.dir === "out" && !m.error ? "text-primary-foreground/70" : "text-muted-foreground"}`}>
                        {m.by ? `${m.by} · ` : ""}{jam(m.at)}
                      </span>
                      {m.error && <span className="block text-12 text-destructive">Gagal: {m.error}</span>}
                    </div>
                  </div>
                ),
              )}
              {pesan.length > 0 && <KeBawah k={`${aktif.key}:${pesan.length}`} />}
            </div>
            <Composer
              key={aktif.key}
              target={aktif.key}
              toId={aktif.toId ?? ""}
              nama={aktif.name ?? ""}
              kanal={aktif.src === "SHOPEE" || aktif.src === "TOKOPEDIA" ? aktif.src : "WEB"}
              templates={templates}
              info={info}
            />
          </div>
        ) : (
          <div className="hidden items-center justify-center text-14 text-muted-foreground md:flex">Pilih percakapan di kiri.</div>
        )}

        {/* Pelanggan */}
        <aside aria-label="Profil pelanggan" className="hidden min-h-0 space-y-4 overflow-y-auto border-l p-3 text-14 xl:block">
          {aktif ? (
            <>
              <div>
                <p className="font-semibold">{aktif.name}</p>
                <p className="text-12 text-muted-foreground">{aktif.contact}</p>
              </div>
              <section className="space-y-1.5">
                <h2 className="text-12 font-medium text-muted-foreground">PESANAN MARKETPLACE</h2>
                {order && order.n > 0 ? (
                  <>
                    <p className="flex justify-between border-b border-dashed pb-1"><span className="text-muted-foreground">Jumlah order</span><b className="tabular-nums">{order.n}</b></p>
                    <p className="flex justify-between border-b border-dashed pb-1"><span className="text-muted-foreground">Total belanja</span><b className="tabular-nums">{rupiah(order.total)}</b></p>
                    {order.last.map((o) => (
                      <div key={o.sn} className="rounded-md border p-2 text-12">
                        <p className="font-semibold">{o.sn}</p>
                        <p className="text-muted-foreground">{statusLabel(o.status)} · {rupiah(o.total)} · {jam(o.at)}</p>
                      </div>
                    ))}
                  </>
                ) : (
                  <p className="text-12 text-muted-foreground">{aktif.src === "IG" || aktif.src === "FB" ? "Belum bisa dicocokkan ke pesanan." : "Belum ada pesanan yang cocok."}</p>
                )}
              </section>
              <section className="space-y-1.5">
                <h2 className="text-12 font-medium text-muted-foreground">CATATAN ADMIN</h2>
                <Catatan key={aktif.key} k={aktif.key} teks={catatan} />
              </section>
            </>
          ) : (
            <p className="text-12 text-muted-foreground">Pilih percakapan untuk melihat profil pelanggan.</p>
          )}
        </aside>
        </>}
      </div>
    </div>
  );
}

function Row({ b, on, href, w, label, now }: { b: Baris; on: boolean; href: string; w: { dot: string; chip: string }; label: string; now: number }) {
  const s = sla(b.perluBalas, now - b.lastAt);
  return (
    <Link href={href} className={`grid grid-cols-[36px_1fr] gap-2 border-b px-3 py-2 hover:bg-muted ${on ? "bg-primary/10" : ""}`}>
      {b.avatar ? (
        // eslint-disable-next-line @next/next/no-img-element -- avatar CDN marketplace
        <img src={b.avatar} alt="" className="size-9 rounded-full object-cover" />
      ) : (
        <span className={`flex size-9 items-center justify-center rounded-full text-12 font-bold ${w.chip}`}>{inisial(b.name)}</span>
      )}
      <span className="min-w-0">
        <span className="flex items-baseline justify-between gap-2">
          <span className={`truncate text-14 ${b.unread ? "font-semibold" : "font-medium"}`}>{b.name}</span>
          <span className="shrink-0 text-12 text-muted-foreground">{jam(b.lastAt)}</span>
        </span>
        <span className="block truncate text-12 text-muted-foreground">{b.lastText}</span>
        <span className="mt-1 flex flex-wrap gap-1">
          <span className={`rounded-full px-1.5 text-[11px] font-semibold ${w.chip}`}>{label}</span>
          <span className={`rounded-full px-1.5 text-[11px] font-semibold ${TONE[s.tone]}`}>{s.label}</span>
          {b.order && <span className="rounded-full bg-muted px-1.5 text-[11px] font-semibold text-muted-foreground">#{b.order}</span>}
          {b.unread > 0 && <span className="rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">{b.unread}</span>}
        </span>
      </span>
    </Link>
  );
}

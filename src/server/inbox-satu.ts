// Inbox gabungan: satu daftar chat dari WA (GOWA/Meta), DM IG, Messenger, Shopee, Tokopedia.
import { prisma } from "@/server/db";
import { gowaAkun } from "@/server/gowa-inbox";
import { DEMO, activeShop } from "@/server/marketplace/sync";
import { listChats } from "@/server/actions/marketplace-chat";
import { buildCatalog } from "@/server/pos-catalog";
import { hpSama } from "@/lib/inbox-satu";

// ponytail: cache memori per proses (1 server). Kuota API TikTok 10.000/hari → daftar chat marketplace 30 dtk, pesan 10 dtk.
const cache = new Map<string, { at: number; v: Promise<unknown> }>();
export function cached<T>(key: string, ms: number, fn: () => Promise<T>): Promise<T> {
  const c = cache.get(key);
  if (c && Date.now() - c.at < ms) return c.v as Promise<T>;
  const v = fn();
  cache.set(key, { at: Date.now(), v });
  v.catch(() => cache.delete(key));
  return v;
}
export const lupa = (prefix: string) => {
  for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k);
};

export type Warna = "emerald" | "violet" | "orange" | "green" | "pink" | "blue";
export type Sumber = { id: string; label: string; grup: "WHATSAPP" | "MARKETPLACE" | "SOSIAL"; warna: Warna };
export type Baris = {
  key: string; // "t:<threadId>" | "SHOPEE:<convId>" | "TOKOPEDIA:<convId>"
  src: string;
  name: string;
  contact: string;
  lastText: string;
  lastAt: number;
  unread: number;
  perluBalas: boolean;
  mine: boolean;
  order: string | null;
  avatar: string | null;
  toId: string | null; // Shopee: id pembeli
};

const MP_LABEL = { SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia" } as const;

export function waLabels(): Promise<Map<string, string>> {
  return prisma.waNumber.findMany({ select: { phoneNumberId: true, label: true } }).then(
    (nums) =>
      new Map([
        ...(process.env.META_LABELS ?? "").split(",").map((x) => x.split("=").map((s) => s.trim()) as [string, string]).filter((x) => x[0] && x[1]),
        ...nums.map((n) => [n.phoneNumberId, n.label] as [string, string]),
      ]),
  );
}

const srcThread = (t: { channel: string; accountId: string }) => (t.channel === "WA" ? (t.accountId.startsWith("gowa:") ? t.accountId : `wa:${t.accountId}`) : t.channel);

/** Daftar sumber + semua chat (terbaru dulu). userId = admin login (untuk "Milik saya"). */
export async function muatInbox(userId: string, src?: string): Promise<{ sumber: Sumber[]; baris: Baris[]; errors: string[] }> {
  // Sumber dipilih (IG / FB / satu nomor WA) → 300 chat terbaru sumber itu saja, supaya tidak tertutup chat WA yang ramai.
  const filter =
    src === "IG" || src === "FB" ? { channel: src } : src?.startsWith("wa:") ? { channel: "WA", accountId: src.slice(3) } : src?.startsWith("gowa:") ? { channel: "WA", accountId: src } : { channel: { not: "IGK" } }; // komentar IG punya menu sendiri
  const [threads, labels, shopee, tokped, blibli] = await Promise.all([
    prisma.inboxThread.findMany({ where: filter, orderBy: { lastAt: "desc" }, take: src ? 300 : 200 }),
    waLabels(),
    activeShop("SHOPEE"),
    activeShop("TOKOPEDIA"),
    activeShop("BLIBLI"),
  ]);
  const ids = threads.map((t) => t.id);
  const [last, lastOut, mp, orders] = await Promise.all([
    prisma.inboxMessage.findMany({ where: { threadId: { in: ids } }, orderBy: { at: "desc" }, distinct: ["threadId"], select: { threadId: true, dir: true } }),
    prisma.inboxMessage.findMany({ where: { threadId: { in: ids }, dir: "out", userId: { not: null } }, orderBy: { at: "desc" }, distinct: ["threadId"], select: { threadId: true, userId: true } }),
    cached("mp:list", 30_000, listChats).catch((e) => ({ convs: [], errors: [e instanceof Error ? e.message : "Chat marketplace gagal dimuat."] })),
    cached("orders30", 60_000, () =>
      prisma.marketplaceOrder.findMany({
        where: { orderedAt: { gte: new Date(Date.now() - 30 * 86400_000) }, shopId: { not: DEMO } },
        orderBy: { orderedAt: "desc" },
        select: { platform: true, orderSn: true, buyer: true, phone: true },
      }),
    ),
  ]);
  const dirOf = new Map(last.map((m) => [m.threadId, m.dir]));
  const selesai = new Map((await prisma.inboxSelesai.findMany({ where: { key: { in: [...ids.map((id) => `t:${id}`), ...mp.convs.map((c) => `${c.platform}:${c.id}`)] } } })).map((x) => [x.key, x.at.getTime()]));
  const beres = (key: string, lastAt: number) => (selesai.get(key) ?? 0) >= lastAt; // ditandai Selesai & belum ada pesan baru
  const ownerOf = new Map(lastOut.map((m) => [m.threadId, m.userId]));
  const mpKeys = mp.convs.map((c) => `${c.platform}:${c.id}`);
  const mpOwner = new Map(
    (
      await prisma.activityLog.findMany({ where: { action: "marketplace_chat_send", entityId: { in: mpKeys } }, orderBy: { createdAt: "desc" }, distinct: ["entityId"], select: { entityId: true, actorId: true } })
    ).map((a) => [a.entityId, a.actorId]),
  );

  const baris: Baris[] = [
    ...threads.map((t) => ({
      key: `t:${t.id}`,
      src: srcThread(t),
      name: t.name || (t.channel === "WA" ? `+${t.contactId}` : `${t.channel} ${t.contactId.slice(-6)}`),
      contact: t.channel === "WA" ? `+${t.contactId}` : t.channel === "IG" ? "Instagram" : "Messenger",
      lastText: t.lastText ?? "",
      lastAt: t.lastAt.getTime(),
      unread: t.unread,
      perluBalas: dirOf.get(t.id) === "in" && !beres(`t:${t.id}`, t.lastAt.getTime()),
      mine: ownerOf.get(t.id) === userId,
      order: t.channel === "WA" ? (orders.find((o) => hpSama(o.phone, t.contactId))?.orderSn ?? null) : null,
      avatar: null,
      toId: null,
    })),
    ...mp.convs.map((c) => {
      const nama = c.name.trim().toLowerCase();
      return {
        key: `${c.platform}:${c.id}`,
        src: c.platform,
        name: c.name,
        contact: MP_LABEL[c.platform],
        lastText: c.last,
        lastAt: c.at,
        unread: c.unread,
        perluBalas: c.unread > 0 && !beres(`${c.platform}:${c.id}`, c.at), // ponytail: API daftar chat tidak memberi arah pesan terakhir; pakai belum-dibaca
        mine: mpOwner.get(`${c.platform}:${c.id}`) === userId,
        order: (nama && orders.find((o) => o.platform === c.platform && o.buyer?.trim().toLowerCase() === nama)?.orderSn) || null,
        avatar: c.avatar,
        toId: c.toId,
      };
    }),
  ].sort((a, b) => b.lastAt - a.lastAt);

  const waMeta = [...new Set(threads.filter((t) => t.channel === "WA" && !t.accountId.startsWith("gowa:")).map((t) => t.accountId))];
  const sumber: Sumber[] = [
    ...gowaAkun().map((a) => ({ id: `gowa:${a.n}`, label: a.label, grup: "WHATSAPP" as const, warna: (/string/i.test(a.label) ? "violet" : "emerald") as Warna })),
    ...waMeta.map((id) => ({ id: `wa:${id}`, label: `WA ${labels.get(id) ?? id.slice(-4)}`, grup: "WHATSAPP" as const, warna: "emerald" as Warna })),
    ...(shopee && shopee.shopId !== DEMO ? [{ id: "SHOPEE", label: "Shopee", grup: "MARKETPLACE" as const, warna: "orange" as Warna }] : []),
    ...(tokped && tokped.shopId !== DEMO ? [{ id: "TOKOPEDIA", label: "Tokopedia", grup: "MARKETPLACE" as const, warna: "green" as Warna }] : []),
    // Blibli: chat hanya lewat iframe Seller Center (tidak masuk daftar chat gabungan).
    ...(blibli && blibli.shopId !== DEMO ? [{ id: "BLIBLI", label: "Blibli", grup: "MARKETPLACE" as const, warna: "blue" as Warna }] : []),
    { id: "IG", label: "DM Instagram", grup: "SOSIAL", warna: "pink" },
    { id: "FB", label: "Facebook", grup: "SOSIAL", warna: "blue" },
  ];
  return { sumber, baris, errors: mp.errors };
}

// --- Produk untuk dikirim di chat ---

export type ProdukChat = { key: string; name: string; img: string | null; price: number; stok: string };
type Item = { platform: string; itemId: string; modelId: string; shopId: string; name: string; localName: string | null; variant: string | null; sku: string | null; localSku: string | null; price: number; stock: number; image: string | null };
const SEL = { platform: true, itemId: true, modelId: true, shopId: true, name: true, localName: true, variant: true, sku: true, localSku: true, price: true, stock: true, image: true } as const;
const RANK: Record<string, number> = { WEBSITE: 0, TOKOPEDIA: 1, SHOPEE: 2 };
const keyOf = (it: Item) => (it.localSku ?? it.sku ?? "").trim().toLowerCase() || `id:${it.platform}:${it.itemId}:${it.modelId}`;
// nama + varian (ukuran/warna) supaya varian bisa dibedakan; nama marketplace kadang sudah memuat varian
const nameOf = (it: Item) => {
  const n = it.localName ?? it.name;
  return it.variant && !n.toLowerCase().includes(it.variant.toLowerCase()) ? `${n} - ${it.variant}` : n;
};

/** Harga sesuai kanal: chat Shopee → harga Shopee, Tokopedia → harga Tokopedia, WA/IG/FB → harga web/toko. */
function pilih(v: Item[], kanal: string) {
  const top = [...v].sort((a, b) => (RANK[a.platform] ?? 9) - (RANK[b.platform] ?? 9))[0];
  return { top, price: (v.find((x) => x.platform === kanal) ?? top).price };
}

export async function stokCabang(key: string, total: number) {
  const cat = await cached("katalog", 120_000, () => buildCatalog(null));
  const c = cat.items.find((x) => x.key === key);
  const s = c?.stocks.filter((x) => x.stock > 0).map((x) => `${x.label} ${x.stock}`).join(" · ");
  return s || `Stok ${c?.stock ?? total}`;
}

const groupBy = (items: Item[]) => {
  const g = new Map<string, Item[]>();
  for (const it of items) (g.get(keyOf(it)) ?? g.set(keyOf(it), []).get(keyOf(it))!).push(it);
  return g;
};

export async function cariProduk(q: string, kanal: string): Promise<ProdukChat[]> {
  const k = q.trim();
  const items = await prisma.marketplaceItem.findMany({
    where: {
      deletedAt: null,
      shopId: { not: DEMO },
      ...(k ? { OR: ["name", "localName", "sku", "localSku"].map((f) => ({ [f]: { contains: k, mode: "insensitive" as const } })) } : {}),
    },
    orderBy: { name: "asc" },
    take: 150,
    select: SEL,
  });
  const out: ProdukChat[] = [];
  for (const [key, v] of [...groupBy(items)].slice(0, 30)) {
    const { top, price } = pilih(v, kanal);
    out.push({ key, name: nameOf(top), img: v.find((x) => x.image)?.image ?? null, price, stok: await stokCabang(key, v.reduce((n, x) => Math.max(n, x.stock), 0)) });
  }
  return out;
}

/** Detail 1 produk (dari key cariProduk) untuk dikirim: foto (maks 3), harga kanal, stok, link Shopee, id Tokopedia. */
export async function produk(key: string, kanal: string) {
  const items = await prisma.marketplaceItem.findMany({
    where: key.startsWith("id:")
      ? { platform: key.split(":")[1], itemId: key.split(":")[2], modelId: key.split(":").slice(3).join(":") }
      : { deletedAt: null, OR: [{ localSku: { equals: key, mode: "insensitive" } }, { localSku: null, sku: { equals: key, mode: "insensitive" } }] },
    select: SEL,
  });
  if (!items.length) return null;
  const { top, price } = pilih(items, kanal);
  const covers = await prisma.marketplaceProduct.findMany({ where: { OR: items.map((i) => ({ platform: i.platform, productId: i.itemId })) }, select: { images: true } });
  const fotos = [...new Set([...items.map((i) => i.image), ...covers.flatMap((c) => (c.images as string[] | null) ?? [])].filter((x): x is string => !!x))].slice(0, 3);
  const shp = items.find((i) => i.platform === "SHOPEE");
  return {
    name: nameOf(top),
    price,
    stok: await stokCabang(key, top.stock),
    fotos,
    shopeeUrl: shp ? `https://shopee.co.id/product/${shp.shopId}/${shp.itemId}` : null,
    tokpedId: items.find((i) => i.platform === "TOKOPEDIA")?.itemId ?? null,
  };
}

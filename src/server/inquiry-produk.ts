// Inquiry per produk: produk yang dibahas di chat Inbox (isi pesan WA/IG, chat Shopee/Tokopedia, tombol Kirim produk)
// dan closing = pelanggan itu membeli PRODUK YANG SAMA ≤ 7 hari (nota toko, tirtonic.com, Shopee/Tokopedia). Semua ukuran = 1 produk.
import { prisma } from "@/server/db";
import { productKey } from "@/server/marketplace/product-groups";
import { cocok, indeks, namaKunci } from "@/lib/produk-chat";
import { normPhone } from "@/lib/pos-rules";
import { HARI_CLOSING } from "@/lib/inquiry";

const MS = HARI_CLOSING * 86_400_000;
export type BarisProduk = { key: string; label: string; chat: number; closing: number; omzet: number };
type Baris = { sku?: string; name?: string; qty?: number; price?: number; total?: number };
type Bahas = { key: string; at: Date; phone: string | null; nama: string | null; mp: string | null };
type Beli = { key: string; at: Date; phone: string | null; nama: string | null; mp: string | null; omzet: number };

const dasar = (n: string, v: string | null) => (v && n.endsWith(` - ${v}`) ? n.slice(0, -(v.length + 3)) : n).replace(/\s*\([^)]*\)\s*$/, "").trim();

export async function produkInbox(dari: Date, sampai: Date): Promise<BarisProduk[]> {
  const items = await prisma.marketplaceItem.findMany({
    where: { purgedAt: null, shopId: { not: "demo" } },
    select: { platform: true, itemId: true, name: true, localName: true, variant: true, sku: true, localSku: true },
  });
  const itemKe = new Map<string, string>(); // "<platform>:<itemId>" → produk (kartu produk di chat marketplace)
  const label = new Map<string, string>();
  const skuKe = new Map<string, string>();
  for (const it of items) {
    const l = dasar(it.localName ?? it.name, it.variant);
    const k = productKey(l);
    if (!k) continue;
    if (!label.has(k)) label.set(k, l);
    itemKe.set(`${it.platform}:${it.itemId}`, k);
    const s = (it.localSku || it.sku || "").trim().toLowerCase();
    if (s) skuKe.set(s, k);
  }
  const ix = indeks([...label].map(([key, l]) => ({ key, label: l })));
  const produkDari = (b: Baris) => (b.sku && skuKe.get(b.sku.trim().toLowerCase())) || (b.name ? cocok(ix, b.name) : null);

  // 1) Dibahas: isi pesan WA/IG (masuk & keluar, tanpa pesan otomatis) + tombol Kirim produk.
  const [pesan, kirim, mpChat] = await Promise.all([
    prisma.inboxMessage.findMany({
      where: { at: { gte: dari, lt: sampai }, text: { not: "" }, NOT: { text: { startsWith: "[Otomatis]" } } },
      select: { threadId: true, text: true, at: true, thread: { select: { channel: true, contactId: true, name: true } } },
      orderBy: { at: "asc" },
    }),
    prisma.inboxKirim.findMany({ where: { at: { gte: dari, lt: sampai } }, select: { target: true, kanal: true, phone: true, nama: true, sku: true, produk: true, at: true }, orderBy: { at: "asc" } }),
    prisma.mpChatPesan.findMany({ where: { at: { gte: dari, lt: sampai }, system: false, OR: [{ text: { not: null } }, { itemId: { not: null } }] }, select: { platform: true, convId: true, buyer: true, text: true, itemId: true, at: true }, orderBy: { at: "asc" } }),
  ]);
  const bahas = new Map<string, Bahas>(); // "<percakapan>|<produk>" → pertama kali dibahas
  const catat = (conv: string, b: Bahas) => { const id = `${conv}|${b.key}`; if (!bahas.has(id)) bahas.set(id, b); };
  for (const m of pesan) {
    if (m.text.length > 600) continue; // broadcast/katalog panjang bukan pembahasan
    const k = cocok(ix, m.text);
    if (k) catat(`t:${m.threadId}`, { key: k, at: m.at, phone: m.thread.channel === "WA" ? normPhone(m.thread.contactId) : null, nama: namaKunci(m.thread.name), mp: null });
  }
  for (const m of mpChat) {
    const k = (m.itemId && itemKe.get(`${m.platform}:${m.itemId}`)) || (m.text ? cocok(ix, m.text) : null);
    if (k) catat(`${m.platform}:${m.convId}`, { key: k, at: m.at, phone: null, nama: null, mp: `${m.platform}:${(m.buyer ?? "").trim().toLowerCase()}` });
  }
  for (const s of kirim) {
    const k = skuKe.get(s.sku.toLowerCase()) ?? cocok(ix, s.produk);
    const mp = s.kanal === "SHOPEE" || s.kanal === "TOKOPEDIA" ? `${s.kanal}:${(s.nama ?? "").trim().toLowerCase()}` : null;
    if (k) catat(s.target, { key: k, at: s.at, phone: s.phone ? normPhone(s.phone) : null, nama: mp ? null : namaKunci(s.nama), mp });
  }

  // 2) Pembelian ≤ 7 hari sesudahnya, per produk.
  const akhir = new Date(+sampai + MS);
  const [nota, order] = await Promise.all([
    prisma.salesReport.findMany({ where: { soldAt: { gte: dari, lt: akhir } }, select: { soldAt: true, phone: true, customer: true, items: true } }),
    prisma.marketplaceOrder.findMany({
      where: { orderedAt: { gte: dari, lt: akhir }, status: { notIn: ["CANCELLED", "UNPAID"] } },
      select: { platform: true, buyer: true, recipient: true, phone: true, orderedAt: true, items: true },
    }),
  ]);
  const beli: Beli[] = [];
  const tambah = (rows: Baris[], b: Omit<Beli, "key" | "omzet">) => {
    for (const r of rows) {
      const k = produkDari(r);
      if (k) beli.push({ ...b, key: k, omzet: r.total ?? (r.price ?? 0) * (r.qty ?? 1) });
    }
  };
  for (const n of nota) tambah((n.items as Baris[]) ?? [], { at: n.soldAt, phone: n.phone ? normPhone(n.phone) : null, nama: namaKunci(n.customer), mp: null });
  for (const o of order)
    tambah((o.items as Baris[]) ?? [], {
      at: o.orderedAt,
      phone: o.phone && !o.phone.includes("*") ? normPhone(o.phone) : null,
      nama: o.platform === "WEBSITE" ? namaKunci(o.recipient ?? o.buyer) : null,
      mp: o.platform === "SHOPEE" || o.platform === "TOKOPEDIA" ? `${o.platform}:${(o.buyer ?? "").trim().toLowerCase()}` : null,
    });
  const perProduk = new Map<string, Beli[]>();
  for (const b of beli) (perProduk.get(b.key) ?? perProduk.set(b.key, []).get(b.key)!).push(b);

  // 3) Cocokkan: nomor WA → username marketplace → nama pelanggan (nota tanpa nomor).
  const out = new Map<string, BarisProduk>();
  for (const b of bahas.values()) {
    const r = out.get(b.key) ?? { key: b.key, label: label.get(b.key) ?? b.key, chat: 0, closing: 0, omzet: 0 };
    r.chat++;
    const hit = (perProduk.get(b.key) ?? []).find(
      (x) => x.at >= b.at && +x.at - +b.at <= MS && ((b.phone && x.phone === b.phone) || (b.mp && x.mp === b.mp) || (b.nama && x.nama === b.nama)),
    );
    if (hit) { r.closing++; r.omzet += hit.omzet; }
    out.set(b.key, r);
  }
  return [...out.values()].sort((a, b) => b.chat - a.chat);
}

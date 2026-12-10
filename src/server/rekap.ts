// Rekap bulanan Order Specialist: chat, waktu balas, closing, pesanan & omzet, iklan, retur, komentar IG, ulasan.
// Baca saja; tiap bagian berdiri sendiri (gagal satu → bagian itu tampil pesan error, sisanya tetap).
import { prisma } from "@/server/db";
import { cached } from "@/server/inbox-satu";
import { DEMO, activeShop, fresh } from "@/server/marketplace/sync";
import { shopeeAdsCampaigns, shopeeAdsDaily } from "@/server/marketplace/shopee";
import { call as ttCall } from "@/server/marketplace/tiktok";
import { returnList } from "@/server/marketplace/shopee-returns";
import { reviews } from "@/server/marketplace/shopee-product";
import { metaAds } from "@/server/meta-ads";
import { googleAds, googleAdsSiap } from "@/server/google-ads";
import { tiktokAdsSiap, tiktokKampanye } from "@/server/tiktok-ads";
import { rentangBulan, waktuBalas, type Msg } from "@/lib/rekap";
import { gowaAkun } from "@/server/gowa-inbox";

export const KANAL_CHAT = ["WA", "IG", "FB", "SHOPEE", "TOKOPEDIA"] as const;
export const NAMA_KANAL: Record<string, string> = { WA: "WhatsApp", IG: "Instagram DM", FB: "Facebook", SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia", WEBSITE: "tirtonic.com", POS: "Toko (POS)" };
const BATAL = ["UNPAID", "CANCELLED", "IN_CANCEL"];
// Status pesanan: belum bayar (bukan omzet), batal, retur (Shopee TO_RETURN) — dipisah supaya angka laporan presisi.
const BELUM_BAYAR = ["UNPAID"];
const BATAL_SAJA = ["CANCELLED", "IN_CANCEL"];
const RETUR = ["TO_RETURN", "RETURNED", "REFUNDED"];
const err = (e: unknown) => (e instanceof Error ? e.message : "Gagal mengambil data.");
const otomatis = (t: string) => /^\[(Otomatis|Auto DM)\]/.test(t);
const tgl = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10); // WIB yyyy-mm-dd

export type BarisChat = { kanal: string; label: string; chat: number; pesan: number; rata: number | null; median: number | null; dibalas: number; tidakDibalas: number };
export type BarisIklan = { kanal: string; ok: boolean; error?: string; biaya: number; omzet: number; order: number; klik: number; impresi: number; kampanye: { nama: string; biaya: number; omzet: number; order: number }[] };
export type Rekap = Awaited<ReturnType<typeof hitung>>;

export const ambilRekap = (bulan: string) => cached(`rekap:${bulan}`, 10 * 60_000, () => hitung(bulan));

async function hitung(bulan: string) {
  const { dari, sampai } = rentangBulan(bulan);
  const akhir = new Date(Math.min(sampai.getTime(), Date.now()) - 1);
  const from = tgl(dari), to = tgl(akhir);
  const [chat, closing, pesanan, iklan, retur, komentar, ulasan] = await Promise.all([
    rekapChat(dari, sampai),
    rekapClosing(dari, sampai),
    rekapPesanan(dari, sampai),
    rekapIklan(from, to),
    rekapRetur(dari, akhir),
    rekapKomentar(dari, sampai),
    rekapUlasan(dari, sampai),
  ]);
  return { bulan, from, to, dibuat: new Date().toISOString(), chat, closing, pesanan, iklan, retur, komentar, ulasan };
}

async function rekapChat(dari: Date, sampai: Date) {
  const [inbox, mp] = await Promise.all([
    prisma.inboxMessage.findMany({
      where: { at: { gte: dari, lt: sampai }, thread: { channel: { in: ["WA", "IG", "FB"] } } },
      select: { threadId: true, dir: true, text: true, at: true, thread: { select: { channel: true, accountId: true } } },
    }),
    prisma.mpChatPesan.findMany({ where: { at: { gte: dari, lt: sampai } }, select: { platform: true, convId: true, mine: true, system: true, at: true } }),
  ]);
  const per: Record<string, Msg[]> = {};
  // WA dipisah per nomor: GOWA "gowa:n" = Admin 1/2 (label GOWA_INBOX), selain itu = nomor resmi Meta (Customer Care).
  const akun = gowaAkun();
  const labelWa = (id: string) => (id.startsWith("gowa:") ? `WA ${akun.find((a) => `gowa:${a.n}` === id)?.label ?? id.slice(5)}` : "WA Customer Care");
  const label: Record<string, string> = {};
  const kunci = (ch: string, acc: string) => {
    if (ch !== "WA") return ch;
    const k = `WA:${acc}`;
    label[k] ??= labelWa(acc);
    return k;
  };
  for (const m of inbox) (per[kunci(m.thread.channel, m.thread.accountId)] ??= []).push({ thread: m.threadId, masuk: m.dir === "in", at: m.at.getTime(), otomatis: m.dir === "out" && otomatis(m.text) });
  for (const m of mp) if (!(m.system && !m.mine)) (per[m.platform] ??= []).push({ thread: m.convId, masuk: !m.mine && !m.system, at: m.at.getTime(), otomatis: m.system });
  const kanal = [...Object.keys(label).sort((a, b) => label[a].localeCompare(label[b])), ...KANAL_CHAT.filter((k) => k !== "WA")];
  const baris: BarisChat[] = kanal.map((k) => {
    const list = per[k] ?? [];
    const masuk = list.filter((m) => m.masuk);
    const w = waktuBalas(list);
    return { kanal: k, label: label[k] ?? NAMA_KANAL[k] ?? k, chat: new Set(masuk.map((m) => m.thread)).size, pesan: masuk.length, rata: w.rata, median: w.median, dibalas: w.n, tidakDibalas: w.tidakDibalas };
  });
  const semua = waktuBalas(Object.values(per).flat());
  const mulaiMp = await prisma.mpChatPesan.findFirst({ orderBy: { at: "asc" }, select: { at: true } });
  return { baris, total: { chat: baris.reduce((a, b) => a + b.chat, 0), pesan: baris.reduce((a, b) => a + b.pesan, 0), rata: semua.rata, median: semua.median }, mulaiMp: mulaiMp?.at.toISOString() ?? null };
}

async function rekapClosing(dari: Date, sampai: Date) {
  const [inq, chatOrder] = await Promise.all([
    prisma.inboxKirim.findMany({ where: { closing: true, closingAt: { gte: dari, lt: sampai } }, select: { target: true, kanal: true, omzet: true } }),
    prisma.marketplaceOrder.findMany({ where: { platform: "WEBSITE", payment: { startsWith: "Chat" }, orderedAt: { gte: dari, lt: sampai }, status: { notIn: BATAL } }, select: { total: true } }),
  ]);
  const perKanal: Record<string, number> = {};
  for (const t of new Map(inq.map((i) => [i.target, i.kanal])).values()) perKanal[t] = (perKanal[t] ?? 0) + 1;
  return {
    chatClosing: new Set(inq.map((i) => i.target)).size,
    omzetInquiry: inq.reduce((a, b) => a + (b.omzet ?? 0), 0),
    perKanal,
    pesananChat: chatOrder.length,
    omzetPesananChat: chatOrder.reduce((a, b) => a + b.total, 0),
  };
}

async function rekapPesanan(dari: Date, sampai: Date) {
  // data contoh (toko DEMO) tidak dihitung
  const rows = await prisma.marketplaceOrder.groupBy({ by: ["platform", "status"], where: { orderedAt: { gte: dari, lt: sampai }, shopId: { not: DEMO } }, _count: true, _sum: { total: true } });
  const per: Record<string, { order: number; omzet: number; batal: number; belumBayar: number; retur: number }> = {};
  for (const r of rows) {
    const p = (per[r.platform] ??= { order: 0, omzet: 0, batal: 0, belumBayar: 0, retur: 0 });
    if (BELUM_BAYAR.includes(r.status)) p.belumBayar += r._count;
    else if (BATAL_SAJA.includes(r.status)) p.batal += r._count;
    else if (RETUR.includes(r.status)) p.retur += r._count;
    else {
      p.order += r._count;
      p.omzet += r._sum.total ?? 0;
    }
  }
  const baris = Object.entries(per).map(([platform, v]) => ({ platform, ...v })).sort((a, b) => b.omzet - a.omzet);
  const jml = (k: "order" | "omzet" | "batal" | "belumBayar" | "retur") => baris.reduce((a, b) => a + b[k], 0);
  return { baris, order: jml("order"), omzet: jml("omzet"), batal: jml("batal"), belumBayar: jml("belumBayar"), retur: jml("retur") };
}

async function rekapIklan(from: string, to: string): Promise<BarisIklan[]> {
  const kosong = (kanal: string, error: string): BarisIklan => ({ kanal, ok: false, error, biaya: 0, omzet: 0, order: 0, klik: 0, impresi: 0, kampanye: [] });
  const top = <T extends { biaya: number }>(k: T[]) => [...k].sort((a, b) => b.biaya - a.biaya).slice(0, 5);
  const google = async (): Promise<BarisIklan> => {
    const s = googleAdsSiap();
    if (s) return kosong("Google Ads", s);
    const g = await googleAds(from, to);
    return { kanal: "Google Ads", ok: true, biaya: g.total.biaya, omzet: g.total.nilai, order: g.total.konversi, klik: g.total.klik, impresi: g.total.impresi, kampanye: top(g.kampanye.map((k) => ({ nama: k.nama, biaya: k.biaya, omzet: k.nilai, order: k.konversi }))) };
  };
  const meta = async (): Promise<BarisIklan> => {
    if (!process.env.META_ADS_TOKEN) return kosong("Meta Ads", "META_ADS_TOKEN belum diisi di server.");
    const m = await metaAds(from, to);
    return { kanal: "Meta Ads", ok: true, biaya: m.total.spend, omzet: m.total.nilaiBeli, order: m.total.beli, klik: m.total.klik, impresi: m.total.impresi, kampanye: top(m.kampanye.map((k) => ({ nama: k.nama, biaya: k.spend, omzet: k.nilaiBeli, order: k.beli }))) };
  };
  const shopee = async (): Promise<BarisIklan> => {
    const shop = await activeShop("SHOPEE");
    if (!shop || shop.shopId === DEMO) return kosong("Shopee Ads", "Toko Shopee belum tersambung.");
    const s = await fresh(shop);
    const sh = (d: string) => d.split("-").reverse().join("-");
    const [hari, kamp] = await Promise.all([shopeeAdsDaily(s.accessToken, s.shopId, sh(from), sh(to)), shopeeAdsCampaigns(s.accessToken, s.shopId, sh(from), sh(to))]);
    const t = hari.reduce((a, d) => ({ biaya: a.biaya + d.expense, omzet: a.omzet + d.gmv, order: a.order + d.order, klik: a.klik + d.clicks, impresi: a.impresi + d.impression }), { biaya: 0, omzet: 0, order: 0, klik: 0, impresi: 0 });
    return { kanal: "Shopee Ads", ok: true, ...t, kampanye: top(kamp.map((k) => ({ nama: k.name, biaya: k.expense, omzet: k.gmv, order: k.order }))) };
  };
  const tokped = async (): Promise<BarisIklan> => {
    const s = tiktokAdsSiap();
    if (s) return kosong("TikTok/Tokopedia Ads", s);
    const k = await tiktokKampanye(from, to);
    const t = k.reduce((a, x) => ({ biaya: a.biaya + x.biaya, omzet: a.omzet + x.omzet, order: a.order + x.order }), { biaya: 0, omzet: 0, order: 0 });
    return { kanal: "TikTok/Tokopedia Ads", ok: true, ...t, klik: 0, impresi: 0, kampanye: top(k) };
  };
  const nama = ["Google Ads", "Meta Ads", "Shopee Ads", "TikTok/Tokopedia Ads"];
  return Promise.all([google, meta, shopee, tokped].map((f, i) => f().catch((e) => kosong(nama[i], err(e) === "BELUM_SAMBUNG" ? "Akun belum disambungkan." : err(e)))));
}

type Retur = { ok: boolean; error?: string; jumlah: number; refund: number; alasan: { teks: string; n: number }[]; produk: { nama: string; n: number }[] };

async function rekapRetur(dari: Date, akhir: Date) {
  const ringkas = (rows: { alasan: string; refund: number; produk: string[] }[]): Retur => {
    const hit = (xs: string[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())].map(([teks, n]) => ({ teks, n })).sort((a, b) => b.n - a.n).slice(0, 5);
    return { ok: true, jumlah: rows.length, refund: rows.reduce((a, r) => a + r.refund, 0), alasan: hit(rows.map((r) => r.alasan || "-")), produk: hit(rows.flatMap((r) => r.produk)).map((x) => ({ nama: x.teks, n: x.n })) };
  };
  const shopee = async (): Promise<Retur> => {
    const shop = await activeShop("SHOPEE");
    if (!shop || shop.shopId === DEMO) return { ok: false, error: "Toko Shopee belum tersambung.", jumlah: 0, refund: 0, alasan: [], produk: [] };
    const s = await fresh(shop);
    const c = { token: s.accessToken, shopId: s.shopId };
    const rows = [];
    // API Shopee maks 15 hari per rentang → pecah per 14 hari.
    for (let t = dari.getTime(); t <= akhir.getTime(); t += 14 * 86_400_000)
      rows.push(...(await returnList(c, Math.floor(t / 1000), Math.floor(Math.min(t + 14 * 86_400_000 - 1000, akhir.getTime()) / 1000))));
    return ringkas(rows.map((r) => ({ alasan: r.textReason || r.reason, refund: r.refund, produk: r.items.map((i) => i.name) })));
  };
  // ponytail: endpoint Return & Refund TikTok Shop 202309 (returns/search), belum diuji dengan data asli.
  const tokped = async (): Promise<Retur> => {
    const shop = await activeShop("TOKOPEDIA");
    if (!shop || shop.shopId === DEMO) return { ok: false, error: "Toko Tokopedia belum tersambung.", jumlah: 0, refund: 0, alasan: [], produk: [] };
    const s = await fresh(shop);
    type R = { return_reason_text?: string; return_reason?: string; refund_amount?: { refund_total?: string }; return_line_items?: { product_name?: string }[] };
    const out: R[] = [];
    let token = "";
    for (let i = 0; i < 20; i++) {
      const d = await ttCall<{ return_orders?: R[]; next_page_token?: string }>("/return_refund/202309/returns/search", {
        method: "POST",
        token: s.accessToken,
        cipher: s.cipher ?? "",
        query: { page_size: 50, ...(token ? { page_token: token } : {}) },
        body: { create_time_ge: Math.floor(dari.getTime() / 1000), create_time_lt: Math.floor(akhir.getTime() / 1000) + 1 },
      });
      out.push(...(d.return_orders ?? []));
      if (!d.next_page_token) break;
      token = d.next_page_token;
    }
    return ringkas(out.map((r) => ({ alasan: r.return_reason_text || r.return_reason || "-", refund: Math.round(Number(r.refund_amount?.refund_total ?? 0)), produk: (r.return_line_items ?? []).map((x) => x.product_name ?? "-") })));
  };
  const gagal = (e: unknown): Retur => ({ ok: false, error: err(e), jumlah: 0, refund: 0, alasan: [], produk: [] });
  const [sh, tk] = await Promise.all([shopee().catch(gagal), tokped().catch(gagal)]);
  return { shopee: sh, tokopedia: tk };
}

async function rekapKomentar(dari: Date, sampai: Date) {
  const rows = await prisma.inboxMessage.findMany({ where: { at: { gte: dari, lt: sampai }, thread: { channel: "IGK" } }, select: { threadId: true, dir: true, text: true } });
  const masuk = rows.filter((r) => r.dir === "in");
  const dibalas = new Set(rows.filter((r) => r.dir === "out").map((r) => r.threadId));
  const orang = new Set(masuk.map((r) => r.threadId));
  return { komentar: masuk.length, orang: orang.size, dibalas: [...orang].filter((t) => dibalas.has(t)).length, contoh: masuk.slice(-5).map((r) => r.text.replace(/^\[[^\]]+\]\s*/, "").slice(0, 120)) };
}

async function rekapUlasan(dari: Date, sampai: Date) {
  const shopee = async () => {
    const shop = await activeShop("SHOPEE");
    if (!shop || shop.shopId === DEMO) return { ok: false, error: "Toko Shopee belum tersambung." } as const;
    const s = await fresh(shop);
    const all = (await reviews({ token: s.accessToken, shopId: s.shopId }, { max: 1500 })).filter((r) => r.time * 1000 >= dari.getTime() && r.time * 1000 < sampai.getTime());
    const bintang = [1, 2, 3, 4, 5].map((b) => all.filter((r) => r.rating === b).length);
    return {
      ok: true,
      jumlah: all.length,
      rata: all.length ? all.reduce((a, r) => a + r.rating, 0) / all.length : null,
      bintang,
      belumDibalas: all.filter((r) => !r.reply).length,
      buruk: all.filter((r) => r.rating <= 3).slice(0, 4).map((r) => ({ rating: r.rating, teks: r.text.slice(0, 160) || "(tanpa teks)" })),
    } as const;
  };
  return { shopee: await shopee().catch((e) => ({ ok: false, error: err(e) }) as const), tokopedia: { ok: false, error: "Data ulasan Tokopedia menyusul (belum tersambung)." } as const };
}

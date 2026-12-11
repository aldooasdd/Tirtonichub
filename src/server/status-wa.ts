// Status WA harian per cabang: 07.30 WIB Hub menyusun 10 konten (foto File Master / foto produk + caption ber-link tirtonic.com),
// 08.00 WA "paket siap" ke Order Specialist cabang itu, 11.00 pengingat kalau belum ditandai "Sudah upload". WA lewat GOWA (WA Tirtonichub).
import { prisma } from "@/server/db";
import { loadProductGroups, type ProductGroup } from "@/server/marketplace/product-groups";
import { buildCatalog, tokoGudang, type Toko } from "@/server/pos-catalog";
import { sendGowa } from "@/server/wa";
import { websiteSlugs } from "@/server/marketplace/website";
import { wibKey, wibMinutes } from "@/server/push/logic";
import { LABEL, TIPS_BAWAAN, caption, rupiah, susunPaket, type Jenis, type Kandidat } from "@/lib/status-wa";

const HARI = 86400_000;
const WEB = () => (process.env.TIRTONIC_WEB_URL || "https://www.tirtonic.com").replace(/\/$/, "");
const APP = () => (process.env.APP_URL || "https://tirtonichub.com").replace(/\/$/, "");
const SEPATU = /sepatu|shoe/i;
const tglId = (d: Date) => d.toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });

type Produk = {
  g: ProductGroup;
  webId: string;
  min: number;
  max: number;
  kategori: string | null;
  foto: string | null;
  stok: Map<string, number>; // branchId → stok
  ukuran: Map<string, number>; // branchId → jumlah varian yang masih ada stok
  laku30: Map<string, number>; // branchId → terjual 30 hari (POS cabang + online)
  lakuTerakhir: number; // ms, 0 = belum pernah
};
type Materi = Awaited<ReturnType<typeof prisma.statusMateri.findMany>>[number];

const hargaTeks = (p: Produk) => (p.min === p.max ? rupiah(p.min) : `Mulai ${rupiah(p.min)}`);
const link = (path: string, jenis: string, cabang: string, tanggal: string) =>
  `${WEB()}${path}?utm_source=whatsapp&utm_medium=status&utm_campaign=status_${tanggal.replaceAll("-", "")}&utm_content=${jenis.toLowerCase()}_${cabang.toLowerCase()}`;

/** Data bersama semua cabang (sekali per penyusunan). */
async function muatData(now: Date, toko: Toko[]) {
  const [groups, cat, fotos, slugs] = await Promise.all([
    loadProductGroups(),
    buildCatalog(null, toko),
    prisma.fotoRil.findMany({ orderBy: { createdAt: "asc" }, select: { produkKey: true, key: true } }),
    websiteSlugs().catch(() => new Map<string, string>()),
  ]);
  const fm = new Map<string, string>();
  for (const f of fotos) if (!fm.has(f.produkKey)) fm.set(f.produkKey, f.key);

  // Hanya produk yang tayang di tirtonic.com (harga Status = harga web, link ke halaman detail).
  const produk = new Map<string, Produk>();
  const skuKe = new Map<string, Produk>();
  for (const g of groups) {
    const web = g.listings.find((l) => l.platform === "WEBSITE" && !l.demo && l.active);
    if (!web || web.minPrice <= 0) continue;
    const foto = fm.has(g.key) ? `fm:${fm.get(g.key)}` : g.image;
    if (!foto) continue;
    const p: Produk = {
      g, webId: ((id) => slugs.get(id) ?? id)(web.ids[0].slice(web.ids[0].indexOf(":") + 1)), min: web.minPrice, max: web.maxPrice,
      kategori: g.category, foto, stok: new Map(), ukuran: new Map(), laku30: new Map(), lakuTerakhir: 0,
    };
    produk.set(g.key, p);
    for (const s of g.skus.split(/\s+/)) if (s.trim()) skuKe.set(s.trim().toLowerCase(), p);
  }
  for (const it of cat.items) {
    const p = skuKe.get(it.key);
    if (!p) continue;
    for (const s of it.stocks) {
      if (!s.branchId || s.stock <= 0) continue;
      p.stok.set(s.branchId, (p.stok.get(s.branchId) ?? 0) + s.stock);
      p.ukuran.set(s.branchId, (p.ukuran.get(s.branchId) ?? 0) + 1);
    }
  }

  const d30 = new Date(now.getTime() - 30 * HARI), d7 = new Date(now.getTime() - 7 * HARI);
  const [pos30, posAkhir, online, restock, terima, ditanya] = await Promise.all([
    prisma.stokGerak.groupBy({ by: ["sku", "branchId"], where: { jenis: "JUAL_POS", at: { gte: d30 } }, _sum: { qty: true } }),
    prisma.stokGerak.groupBy({ by: ["sku"], where: { jenis: "JUAL_POS" }, _max: { at: true } }),
    prisma.marketplaceOrder.findMany({ where: { orderedAt: { gte: new Date(now.getTime() - 180 * HARI) }, status: { notIn: ["CANCELLED", "UNPAID"] } }, select: { items: true, orderedAt: true } }),
    prisma.stokGerak.findMany({ where: { at: { gte: d7 }, sebelum: { lte: 0 }, sesudah: { gt: 0 } }, select: { sku: true, branchId: true } }),
    prisma.stokGerak.findMany({ where: { at: { gte: d7 }, jenis: { in: ["TERIMA", "TRANSFER_MASUK"] }, qty: { gt: 0 } }, select: { sku: true, branchId: true } }),
    prisma.inboxKirim.groupBy({ by: ["sku"], where: { at: { gte: d7 } }, _count: { _all: true } }),
  ]);
  const p = (sku: string | null | undefined) => (sku ? skuKe.get(sku.trim().toLowerCase()) : undefined);
  const onlineAll = new Map<Produk, number>(); // pesanan online dihitung untuk semua cabang
  for (const r of pos30) {
    const x = p(r.sku);
    if (x) x.laku30.set(r.branchId, (x.laku30.get(r.branchId) ?? 0) - (r._sum.qty ?? 0));
  }
  for (const r of posAkhir) {
    const x = p(r.sku);
    if (x && r._max.at) x.lakuTerakhir = Math.max(x.lakuTerakhir, r._max.at.getTime());
  }
  for (const o of online)
    for (const it of (o.items as { sku?: string | null; qty?: number }[] | null) ?? []) {
      const x = p(it.sku);
      if (!x) continue;
      x.lakuTerakhir = Math.max(x.lakuTerakhir, o.orderedAt.getTime());
      if (o.orderedAt >= d30) onlineAll.set(x, (onlineAll.get(x) ?? 0) + (it.qty ?? 1));
    }
  const perCabang = (rows: { sku: string; branchId: string }[]) => {
    const m = new Map<string, Set<Produk>>();
    for (const r of rows) {
      const x = p(r.sku);
      if (x) (m.get(r.branchId) ?? m.set(r.branchId, new Set()).get(r.branchId)!).add(x);
    }
    return m;
  };
  const tanya = new Map<Produk, number>();
  for (const r of ditanya) {
    const x = p(r.sku);
    if (x) tanya.set(x, (tanya.get(x) ?? 0) + r._count._all);
  }
  return { produk, onlineAll, restock: perCabang(restock), terima: perCabang(terima), tanya, d7 };
}
type Data = Awaited<ReturnType<typeof muatData>>;

async function materiAktif(tanggal: string) {
  const hari = new Date(`${tanggal}T00:00:00Z`);
  return prisma.statusMateri.findMany({
    where: { aktif: true, AND: [{ OR: [{ mulai: null }, { mulai: { lte: hari } }] }, { OR: [{ akhir: null }, { akhir: { gte: hari } }] }] },
    orderBy: { createdAt: "desc" },
  });
}

type Isi = Omit<Parameters<typeof prisma.statusItem.create>[0]["data"], "paket" | "paketId" | "urutan">;

/** Susun 10 konten satu cabang. */
function susunCabang(t: Toko, tanggal: string, hari: number, data: Data, materi: Materi[], terpakai: Set<string>): Isi[] {
  const b = t.id;
  const semua = [...data.produk.values()].filter((p) => (p.stok.get(b) ?? 0) > 0);
  const laku = (p: Produk) => (p.laku30.get(b) ?? 0) + (data.onlineAll.get(p) ?? 0);
  const kand = (jenis: Jenis, p: Produk): Kandidat => ({
    jenis, key: p.g.key, produk: true, kategori: p.kategori, teks: p.g.title, harga: p.min,
    sepatuSedikit: SEPATU.test(`${p.kategori ?? ""} ${p.g.title}`) && (p.ukuran.get(b) ?? 0) <= 2,
  });
  const urut = (xs: Produk[], skor: (p: Produk) => number) => [...xs].sort((a, c) => skor(c) - skor(a));

  const materiInfo = new Map<string, Materi>();
  const kandMateri = (j: Jenis) =>
    materi.filter((m) => m.jenis === j && (!m.produkKey || (data.produk.get(m.produkKey)?.stok.get(b) ?? 0) > 0)).map((m): Kandidat => {
      // promo/paket/cuci boleh tampil tiap hari selama berlaku; testimoni & tips tidak diulang 7 hari
      const key = ["PROMO", "PAKET", "CUCI"].includes(j) ? `m:${m.id}:${tanggal}` : `m:${m.id}`;
      materiInfo.set(key, m);
      const p = m.produkKey ? data.produk.get(m.produkKey) : undefined;
      return { jenis: j, key, produk: false, kategori: p?.kategori ?? null, teks: `${m.judul} ${p?.g.title ?? ""}`, harga: m.harga ?? p?.min ?? null };
    });
  const tipsBawaan = TIPS_BAWAAN.map((x, i) => ({ x, key: `tips:${i}` }));
  const pools: Partial<Record<Jenis, Kandidat[]>> = {
    PROMO: kandMateri("PROMO"),
    RESTOCK: urut([...(data.restock.get(b) ?? [])].filter((p) => laku(p) > 0 && (p.stok.get(b) ?? 0) > 0), laku).map((p) => kand("RESTOCK", p)),
    STOK_TIPIS: urut(semua.filter((p) => (p.stok.get(b) ?? 0) <= 3 && laku(p) >= 1), laku).map((p) => kand("STOK_TIPIS", p)),
    CUCI: kandMateri("CUCI"),
    DITANYA: urut(semua.filter((p) => (data.tanya.get(p) ?? 0) >= 2), (p) => data.tanya.get(p) ?? 0).map((p) => kand("DITANYA", p)),
    TERLARIS: urut(semua.filter((p) => laku(p) >= 2), laku).map((p) => kand("TERLARIS", p)),
    BARU: urut(semua.filter((p) => data.terima.get(b)?.has(p) || p.g.dibuat >= data.d7.getTime()), (p) => p.g.dibuat).map((p) => kand("BARU", p)),
    PAKET: kandMateri("PAKET"),
    MURAH: urut(semua.filter((p) => p.min <= 500_000 && (p.stok.get(b) ?? 0) >= 3), laku).map((p) => kand("MURAH", p)),
    TESTIMONI: kandMateri("TESTIMONI"),
    TIPS: [
      ...kandMateri("TIPS"),
      ...[...tipsBawaan.slice(hari % tipsBawaan.length), ...tipsBawaan.slice(0, hari % tipsBawaan.length)].map(({ x, key }): Kandidat => ({ jenis: "TIPS", key, produk: false, kategori: null, teks: x.judul, harga: null })),
    ],
    STOK_BANYAK: urut(semua.filter((p) => (p.stok.get(b) ?? 0) >= 3), (p) => p.stok.get(b) ?? 0).map((p) => kand("STOK_BANYAK", p)),
    LAMA: [...semua].sort((a, c) => (a.lakuTerakhir || a.g.dibuat) - (c.lakuTerakhir || c.g.dibuat)).map((p) => kand("LAMA", p)),
  };

  return susunPaket(pools, hari, terpakai).map((k): Isi => {
    const ln = (path: string) => link(path, k.jenis, t.label, tanggal);
    const m = materiInfo.get(k.key);
    const tip = k.key.startsWith("tips:") ? TIPS_BAWAAN[+k.key.slice(5)] : null;
    const p = k.produk ? data.produk.get(k.key) : m?.produkKey ? data.produk.get(m.produkKey) : undefined;
    const url = ln(p ? `/product/${p.webId}` : "/");
    const base = { jenis: k.jenis, produkKey: k.key, label: LABEL[k.jenis] };
    if (tip) return { ...base, judul: tip.judul, foto: null, caption: caption("TIPS", { nama: tip.judul, isi: tip.isi, cabang: t.label, link: url }) };
    if (m) {
      const harga = m.harga ? rupiah(m.harga) : p ? hargaTeks(p) : null;
      const normal = m.hargaNormal ? rupiah(m.hargaNormal) : null;
      return {
        ...base,
        judul: m.jenis === "TESTIMONI" ? m.isi ?? m.judul : m.jenis === "PAKET" ? m.judul : p?.g.title ?? m.judul,
        harga: m.jenis === "TESTIMONI" || m.jenis === "TIPS" ? null : harga,
        hargaCoret: m.jenis === "TESTIMONI" || m.jenis === "TIPS" ? null : normal,
        foto: m.fotoKey ? `fm:${m.fotoKey}` : p?.foto ?? null,
        caption: caption(k.jenis, { nama: m.jenis === "PAKET" ? m.judul : p?.g.title ?? m.judul, harga, hargaNormal: normal, cabang: t.label, link: url, isi: m.isi ?? m.judul, nama2: m.nama, kota: m.kota, akhir: m.akhir ? tglId(m.akhir) : null }),
      };
    }
    const x = p!;
    const harga = hargaTeks(x);
    return { ...base, judul: x.g.title, harga, foto: x.foto, caption: caption(k.jenis, { nama: x.g.title, harga, stok: x.stok.get(b) ?? 0, cabang: t.label, link: url }) };
  });
}

/** Susun paket hari ini untuk semua cabang (yang belum ada). ulang = susun ulang paket yang belum diupload. */
export async function buatPaket(now = new Date(), opt: { ulang?: boolean; branchId?: string } = {}): Promise<number> {
  const tanggal = wibKey(now);
  const toko = (await tokoGudang()).filter((t) => !opt.branchId || t.id === opt.branchId);
  const ada = await prisma.statusPaket.findMany({ where: { tanggal, branchId: { in: toko.map((t) => t.id) } }, select: { id: true, branchId: true, postedAt: true } });
  const perlu = toko.filter((t) => {
    const p = ada.find((a) => a.branchId === t.id);
    return !p || (opt.ulang && !p.postedAt);
  });
  if (!perlu.length) return 0;
  const [data, materi] = await Promise.all([muatData(now, toko), materiAktif(tanggal)]);
  const hari = new Date(`${tanggal}T00:00:00Z`).getUTCDay();
  const dari = wibKey(new Date(now.getTime() - 7 * HARI));
  let n = 0;
  for (const t of perlu) {
    const lalu = await prisma.statusItem.findMany({ where: { produkKey: { not: null }, paket: { branchId: t.id, tanggal: { gte: dari, lt: tanggal } } }, select: { produkKey: true } });
    const items = susunCabang(t, tanggal, hari, data, materi, new Set(lalu.map((x) => x.produkKey!)));
    const lama = ada.find((a) => a.branchId === t.id);
    await prisma.$transaction(async (tx) => {
      if (lama) await tx.statusItem.deleteMany({ where: { paketId: lama.id } });
      const paket = lama ?? (await tx.statusPaket.create({ data: { tanggal, branchId: t.id } }));
      await tx.statusItem.createMany({ data: items.map((x, i) => ({ ...x, paketId: paket.id, urutan: i + 1 })) });
    });
    n++;
  }
  return n;
}

/** Order Specialist cabang ini (kalau belum ada yang dipetakan ke cabang: OS tanpa cabang). */
async function penerima(branchId: string): Promise<string[]> {
  const os = await prisma.user.findMany({ where: { isActive: true, roles: { some: { role: { code: "ORDER_SPECIALIST" } } } }, select: { waNumber: true, branchId: true } });
  const cabang = os.filter((u) => u.branchId === branchId);
  return (cabang.length ? cabang : os.filter((u) => !u.branchId)).map((u) => u.waNumber);
}

/** Tiap menit: 07.30 susun, 08.00 WA paket siap, 11.00 pengingat bila belum upload. */
export async function statusWaTick(now = new Date()) {
  const menit = wibMinutes(now);
  if (menit < 7 * 60 + 30 || menit >= 20 * 60) return;
  await buatPaket(now);
  if (menit < 8 * 60) return;
  const tanggal = wibKey(now);
  const pakets = await prisma.statusPaket.findMany({ where: { tanggal, postedAt: null }, select: { id: true, branchId: true, ingatPagi: true, ingatSiang: true, _count: { select: { items: true } } } });
  const toko = new Map((await tokoGudang()).map((t) => [t.id, t.label]));
  const url = `${APP()}/channel/status-wa`;
  for (const p of pakets) {
    const cabang = toko.get(p.branchId) ?? "";
    let teks: string | null = null;
    // tandai dulu (updateMany bersyarat) baru kirim → tidak dobel walau dua proses jalan
    if (!p.ingatPagi && menit < 11 * 60) {
      const r = await prisma.statusPaket.updateMany({ where: { id: p.id, ingatPagi: null }, data: { ingatPagi: now } });
      if (r.count) teks = `Status WA ${cabang} hari ini sudah siap (${p._count.items} konten). Unduh gambar & salin caption di ${url}, posting sebelum 10.00, lalu tekan *Sudah upload*.`;
    } else if (!p.ingatSiang && menit >= 11 * 60) {
      const r = await prisma.statusPaket.updateMany({ where: { id: p.id, ingatSiang: null }, data: { ingatSiang: now } });
      if (r.count) teks = `Pengingat: Status WA ${cabang} hari ini belum diupload. Posting sekarang lalu tekan *Sudah upload* di ${url}`;
    }
    if (teks) for (const wa of await penerima(p.branchId)) await sendGowa(wa, teks);
  }
}

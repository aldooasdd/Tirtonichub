"use server";

// Tukar barang pesanan online (Order Specialist): barang di nota diganti barang lain yang harganya tidak lebih mahal.
// Nota rekap Finance (SalesReport online) ikut diganti, stok cabang penyiap disesuaikan, POS cabang itu cetak ulang nota (Nota online).
// Sinkron pesanan menimpa items MarketplaceOrder → penukaran disimpan di AkSetting "tukar:<platform>:<sn>" dan dipakai saat nota online dibaca.
import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireOnlineSales } from "@/server/auth/rbac";
import { catatGerak } from "@/server/stok-gerak";
import { logActivity } from "@/server/activity-log";
import { bacaPisah, cabangBarang, kunciBarang, samaBarang, simpanPisah, skuBarang } from "@/server/marketplace/nota-online";

type Item = { name: string; qty: number; price: number; total?: number; note?: string | null; sku?: string | null };
type Tukar = { dari: string; ke: string; sku: string; at: string; by: string };
const kunci = (platform: string, sn: string) => `tukar:${platform}:${sn}`;
const rp = (n: number) => "Rp " + n.toLocaleString("id-ID");

async function muat(no: string) {
  const orderSn = no.trim().toUpperCase();
  const [o, r] = await Promise.all([
    prisma.marketplaceOrder.findFirst({ where: { orderSn: { equals: orderSn, mode: "insensitive" } }, select: { id: true, platform: true, orderSn: true, buyer: true, recipient: true, branchId: true, items: true } }),
    prisma.salesReport.findFirst({ where: { channel: "online", notaNo: { equals: orderSn, mode: "insensitive" } } }),
  ]);
  return { o, r };
}

/** Isi nota (versi rekap Finance) + cabang penyiap tiap barang. */
export async function tukarCari(no: string) {
  await requireOnlineSales();
  const { o, r } = await muat(no);
  if (!o) return { ok: false as const, message: "Pesanan tidak ditemukan." };
  if (!r) return { ok: false as const, message: "Nota belum masuk rekap (belum dicetak di POS cabang). Cetak dulu, baru bisa ditukar." };
  const [pisah, cabang, tukar] = await Promise.all([
    bacaPisah(o.platform, o.orderSn),
    prisma.branch.findMany({ select: { id: true, name: true } }),
    prisma.akSetting.findUnique({ where: { key: kunci(o.platform, o.orderSn) } }),
  ]);
  const riwayat = tukar ? (JSON.parse(tukar.value) as Tukar[]) : [];
  const asalNama = (n: string) => { let x = n; for (const t of [...riwayat].reverse()) if (t.ke === x) x = t.dari; return x; }; // nama asli di pesanan (untuk cabang pisah)
  const nama = (id: string | null | undefined) => cabang.find((b) => b.id === id)?.name.replace(/^Tirtonic\s+/i, "") ?? "Belum ada cabang";
  return {
    ok: true as const,
    orderSn: o.orderSn, platform: o.platform, buyer: o.recipient ?? o.buyer,
    lines: (r.items as Item[]).map((i) => ({ name: i.name, qty: i.qty, price: i.price, note: i.note ?? null, cabang: nama(cabangBarang(pisah, asalNama(i.name))?.b ?? o.branchId) })),
    riwayat,
  };
}

/** Barang pengganti dari Produk Accurate: harga ≤ maks, ada harga. Stok per cabang dari Hub. */
export async function tukarPengganti(q: string, maks: number) {
  await requireOnlineSales();
  const kata = q.trim().split(/\s+/).filter(Boolean).slice(0, 6);
  if (!kata.length) return [];
  const ps = await prisma.produkAccurate.findMany({
    where: { aktif: true, upc: { not: null }, harga: { gt: 0, lte: maks }, AND: kata.map((k) => ({ name: { contains: k, mode: "insensitive" as const } })) },
    orderBy: { name: "asc" },
    take: 40,
    select: { upc: true, name: true, harga: true },
  });
  const stok = await prisma.stokCabang.findMany({ where: { sku: { in: ps.map((p) => p.upc!.toLowerCase()) } }, select: { sku: true, branchId: true, qty: true } });
  return ps.map((p) => ({ upc: p.upc!, name: p.name, harga: p.harga!, stok: stok.filter((s) => s.sku === p.upc!.toLowerCase()).map((s) => ({ branchId: s.branchId, qty: s.qty })) }));
}

/** Ganti 1 barang di nota. Harga baris tetap harga yang dibayar pembeli (pengganti tidak boleh lebih mahal). */
export async function tukarSimpan(input: { orderSn: string; lama: string; upc: string }): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireOnlineSales();
  const { o, r } = await muat(input.orderSn);
  if (!o || !r) return { ok: false, message: "Nota tidak ditemukan di rekap." };
  const items = r.items as Item[];
  const i = items.findIndex((x) => x.name === input.lama);
  if (i < 0) return { ok: false, message: "Barang tidak ada di nota (mungkin sudah ditukar). Muat ulang." };
  const baru = await prisma.produkAccurate.findFirst({ where: { upc: input.upc, aktif: true }, select: { upc: true, name: true, harga: true } });
  if (!baru?.upc || !baru.harga) return { ok: false, message: "Barang pengganti tidak ditemukan / belum ada harga." };
  const lama = items[i];
  if (baru.harga > lama.price) return { ok: false, message: `Harga pengganti (${rp(baru.harga)}) lebih mahal dari barang di nota (${rp(lama.price)}).` };
  if (kunciBarang(baru.name) === kunciBarang(lama.name)) return { ok: false, message: "Barang pengganti sama dengan barang di nota." };

  const tk = await prisma.akSetting.findUnique({ where: { key: kunci(o.platform, o.orderSn) } });
  const riwayat = tk ? (JSON.parse(tk.value) as Tukar[]) : [];
  let asal = lama.name;
  for (const t of [...riwayat].reverse()) if (t.ke === asal) asal = t.dari;
  const pisah = await bacaPisah(o.platform, o.orderSn);
  const branchId = cabangBarang(pisah, asal)?.b ?? o.branchId;
  if (!branchId) return { ok: false, message: "Pesanan belum punya cabang penyiap." };

  // SKU barang lama: tukar sebelumnya → resolver nota online
  const skuLama = riwayat.find((t) => t.ke === lama.name)?.sku || (await skuBarang(o.platform, o.orderSn, (o.items as Item[] | null) ?? [], [asal]))(asal);

  items[i] = { ...lama, name: baru.name, sku: baru.upc, note: [`Tukar dari ${lama.name}`, lama.note].filter(Boolean).join(" · ").slice(0, 200) };
  await prisma.salesReport.update({ where: { id: r.id }, data: { items } });
  // nama asli di pesanan tetap jadi kunci (sinkron menimpa items); pengganti berantai mengikuti entri terakhir
  const next = [...riwayat.filter((t) => t.ke !== lama.name), { dari: asal, ke: baru.name, sku: baru.upc, at: new Date().toISOString(), by: ctx.userId }];
  await prisma.akSetting.upsert({ where: { key: kunci(o.platform, o.orderSn) }, create: { key: kunci(o.platform, o.orderSn), value: JSON.stringify(next) }, update: { value: JSON.stringify(next) } });
  // cabang pisah dikunci nama asli → tidak berubah; kalau entri pisah memakai nama barang lama hasil tukar, ikut dipindah
  const p = cabangBarang(pisah, lama.name);
  if (p && !samaBarang(p.k, asal)) { delete pisah[p.k]; pisah[kunciBarang(asal)] = { b: p.b, ...(p.n ? { n: p.n } : {}) }; await simpanPisah(o.platform, o.orderSn, pisah); }

  // stok cabang penyiap: barang lama kembali, pengganti keluar
  const ref = { branchId, refType: "TUKAR", refId: `${o.platform}:${o.orderSn}`, userId: ctx.userId };
  if (skuLama) await catatGerak({ ...ref, sku: skuLama, nama: lama.name, qty: lama.qty, jenis: "TUKAR_ONLINE", catatan: `Tukar barang ${o.orderSn} → ${baru.name}` }).catch((e) => console.error("[tukar] stok lama", e));
  await catatGerak({ ...ref, sku: baru.upc, nama: baru.name, qty: -lama.qty, jenis: "TUKAR_ONLINE", catatan: `Tukar barang ${o.orderSn} (ganti ${lama.name})` }).catch((e) => console.error("[tukar] stok baru", e));

  await logActivity(ctx, { action: "TUKAR_BARANG", entity: "SalesReport", entityId: r.id, before: { orderSn: o.orderSn, barang: lama.name }, after: { orderSn: o.orderSn, barang: baru.name, cabang: branchId } }).catch(() => null);
  revalidatePath("/penjualan-online/tukar-barang");
  return { ok: true, message: `${lama.name} ditukar ${baru.name}.${skuLama ? "" : " Stok barang lama tidak dikembalikan otomatis (SKU tidak ketemu) — sesuaikan manual."} Cetak ulang nota di POS cabang penyiap (Nota online).` };
}

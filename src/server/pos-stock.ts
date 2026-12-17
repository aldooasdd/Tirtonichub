// Potong stok marketplace setelah transaksi kasir /pos.
// Barang 1 SKU bisa tayang di Tokopedia & Shopee; gudang cabang tercatat di keduanya (stok cerminan),
// jadi qty dikurangi di gudang cabang sumber pada TIAP platform yang gudangnya dipetakan ke cabang itu.
import { prisma } from "@/server/db";
import { DEMO, mustShop } from "@/server/marketplace/sync";
import * as shopee from "@/server/marketplace/shopee";
import * as tt from "@/server/marketplace/tiktok-ops";
import { tiktokSetStock } from "@/server/marketplace/tiktok";
import { bolehUbah } from "@/lib/flags";
import { notifyRole } from "@/server/notify";
import { logActivity } from "@/server/activity-log";
import type { RoleCode } from "@/generated/prisma";
import { cocokSku } from "@/server/pos-catalog";
import { stokSetengah } from "@/lib/pos-rules";

type Wh = { id: string; stock: number };
export type StockLine = { sku: string; qty: number; fromBranchId: string };
export type Result = { sku: string; platform: string; warehouse: string; before?: number; after?: number; error?: string };

/** Stok terbaru 1 varian di 1 gudang langsung dari marketplace. */
async function readStock(platform: string, itemId: string, modelId: string, whId: string): Promise<number> {
  const s = await mustShop(platform as "SHOPEE" | "TOKOPEDIA");
  if (platform === "SHOPEE") {
    const rows = await shopee.shopeeLocationStock(s.accessToken, s.shopId, itemId);
    const r = rows.find((x) => x.modelId === modelId) ?? rows[0];
    return r?.locations.find((l) => l.id === whId)?.stock ?? 0;
  }
  const inv = await tt.inventory({ token: s.accessToken, cipher: s.cipher ?? "" }, [itemId]);
  return inv.find((k) => k.skuId === modelId)?.warehouses.find((w) => w.id === whId)?.available ?? 0;
}

export async function writeStock(platform: string, itemId: string, modelId: string, whId: string, stock: number) {
  const s = await mustShop(platform as "SHOPEE" | "TOKOPEDIA");
  if (platform === "SHOPEE") await shopee.shopeeSetLocationStock(s.accessToken, s.shopId, itemId, modelId, whId, stock);
  else await tiktokSetStock(s.accessToken, s.cipher ?? "", itemId, modelId, whId || null, stock);
}

/** Senar 0,5 (hybrid): qty nota → qty stok bilangan bulat. Penanda "½ terbuka" per SKU+cabang = 1 baris PushLog
 *  (ada = sisa ½). Hapus-atau-buat atomik, jadi dua nota bersamaan tidak memakai sisa yang sama. */
export async function qtyStok(sku: string, branchId: string, q: number, arah: "jual" | "retur"): Promise<number> {
  if (Number.isInteger(q)) return q;
  const key = `setengah:${branchId}:${sku.toLowerCase()}`;
  const ada = (await prisma.pushLog.deleteMany({ where: { key } })).count > 0;
  const h = stokSetengah(q, ada, arah);
  if (h.terbuka) await prisma.pushLog.create({ data: { key } }).catch(() => null);
  return h.stok;
}

/** Jalan di belakang (kasir tak menunggu). Gagal → catat & beri tahu Tirtonic Channel. */
export async function deductPosStock(lines: StockLine[], ctx: { notaNo: string; userId: string; role: RoleCode | undefined }) {
  const results: Result[] = [];
  const branches = await prisma.branch.findMany({ select: { id: true, warehouseIds: true } });
  const whOf = new Map(branches.map((b) => [b.id, new Set(b.warehouseIds)]));

  const { hubMulai, ubahStok, dorongTotal } = await import("@/server/stok-hub");
  if (await hubMulai()) {
    const { tulisGerak } = await import("@/server/stok-gerak");
    for (const l0 of lines) {
      if (!l0.sku) continue;
      const qty = await qtyStok(l0.sku, l0.fromBranchId, l0.qty, "jual");
      if (qty <= 0) continue;
      const s = await ubahStok(l0.sku, l0.fromBranchId, { qty: -qty });
      const res = await dorongTotal(l0.sku);
      if (s.sebelum < qty) res.push({ sku: l0.sku, platform: "HUB", warehouse: "", error: `stok ${s.sebelum}, terjual ${qty}` });
      results.push(...res);
      await tulisGerak({ sku: l0.sku, branchId: l0.fromBranchId, qty: -qty, jenis: "JUAL_POS", refType: "POS", refId: ctx.notaNo, userId: ctx.userId, results: res.filter((r) => r.platform !== "HUB"), ...s, hub: true }).catch(() => {});
    }
    lines = [];
  }
  // Senar 0,5: qty jadi qty stok (½ pertama potong 1, ½ berikutnya pakai sisa); 0 = tak ada yang dipotong.
  lines = await Promise.all(lines.map(async (l) => (whOf.get(l.fromBranchId)?.size && l.sku ? { ...l, qty: await qtyStok(l.sku, l.fromBranchId, l.qty, "jual") } : l)));
  for (const l of lines) {
    const wh = whOf.get(l.fromBranchId);
    if (!wh?.size || !l.sku || l.qty <= 0) continue;
    const items = await prisma.marketplaceItem.findMany({
      where: {
        deletedAt: null,
        platform: { in: ["TOKOPEDIA", "SHOPEE"] },
        OR: cocokSku(l.sku),
      },
    });
    for (const it of items) {
      if (!bolehUbah(it.platform) || it.shopId === DEMO) continue;
      const list = (it.whStock as Wh[] | null) ?? [];
      // Gudang cabang sumber di platform ini; lebih dari satu → yang stoknya paling banyak.
      const target = list.filter((w) => wh.has(`${it.platform}:${w.id}`)).sort((a, b) => b.stock - a.stock)[0];
      if (!target) continue;
      const r: Result = { sku: l.sku, platform: it.platform, warehouse: target.id };
      try {
        const before = await readStock(it.platform, it.itemId, it.modelId, target.id);
        // ponytail: stok tak pernah minus; kalau kurang, jadi 0 dan dicatat (barang fisik sudah keluar).
        const after = Math.max(0, before - l.qty);
        await writeStock(it.platform, it.itemId, it.modelId, target.id, after);
        await prisma.marketplaceItem.update({
          where: { id: it.id },
          data: { stock: Math.max(0, it.stock - (before - after)), whStock: list.map((w) => (w.id === target.id ? { ...w, stock: after } : w)) },
        });
        Object.assign(r, { before, after });
        if (before < l.qty) r.error = `stok ${before}, terjual ${l.qty}`;
      } catch (e) {
        r.error = e instanceof Error ? e.message : "gagal";
      }
      results.push(r);
    }
  }

  // Kartu stok WMS: 1 gerak per baris nota (stok marketplace sudah dipotong di atas).
  const { tulisGerak } = await import("@/server/stok-gerak");
  for (const l of lines)
    if (l.sku && l.qty > 0 && whOf.get(l.fromBranchId)?.size)
      await tulisGerak({ sku: l.sku, branchId: l.fromBranchId, qty: -l.qty, jenis: "JUAL_POS", refType: "POS", refId: ctx.notaNo, userId: ctx.userId, results: results.filter((r) => r.sku === l.sku) }).catch(() => {});

  if (ctx.role)
    await logActivity({ userId: ctx.userId, activeRole: ctx.role }, { action: "pos_stok", entity: "SalesReport", entityId: ctx.notaNo, after: { results } }).catch(() => {});
  const bad = results.filter((r) => r.error);
  if (bad.length)
    await notifyRole("ORDER_SPECIALIST", {
      type: "pos_stock",
      title: `Potong stok kasir ${ctx.notaNo}: ${bad.length} perlu dicek`,
      body: bad.map((r) => `${r.sku} (${({ SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia", WEBSITE: "Tirtonic.com", BLIBLI: "Blibli", HUB: "Stok Hub" } as Record<string, string>)[r.platform] ?? r.platform}): ${r.error}`).join("\n").slice(0, 900),
      link: "/channel/produk",
    }).catch(() => {});
}

/** Edit stok (Pasangkan Tag): stok 1 SKU di 1 cabang dijadikan `target` di tiap listing Tokopedia & Shopee. keys = gudang cabang itu ("PLATFORM:id").
 *  Listing yang belum punya stok di gudang cabang itu → dibuatkan, kalau gudangnya cuma satu. */
export async function setBranchStock(sku: string, keys: string[], target: number): Promise<Result[]> {
  return aturStokCabang(sku, keys, () => target);
}

/** Stok 1 SKU di 1 cabang: `hitung(stok terkini)` → stok baru, di tiap listing Tokopedia & Shopee (stok cerminan).
 *  WMS: delta (b) => b + qty, opname () => angka fisik. platforms = hanya platform ini (ulang sinkron yang gagal). */
export async function aturStokCabang(sku: string, keys: string[], hitung: (before: number) => number, platforms?: string[]): Promise<Result[]> {
  const wh = new Set(keys);
  const items = await prisma.marketplaceItem.findMany({
    where: {
      deletedAt: null,
      shopId: { not: DEMO },
      platform: { in: platforms ?? ["TOKOPEDIA", "SHOPEE"] },
      OR: cocokSku(sku),
    },
  });
  const results: Result[] = [];
  for (const it of items) {
    const list = (it.whStock as Wh[] | null) ?? [];
    const mine = list.filter((w) => wh.has(`${it.platform}:${w.id}`)).sort((x, y) => y.stock - x.stock);
    const milik = keys.filter((k) => k.startsWith(`${it.platform}:`)).map((k) => k.slice(it.platform.length + 1));
    // id kosong = toko tanpa multi-gudang: jangan dibuatkan gudang baru. Tokopedia (TikTok Shop) menolak menambah gudang
    // ke SKU yang sudah ada ("warehouse changes are not permitted") → hanya Shopee yang dibuatkan.
    if (!mine.length && it.platform === "SHOPEE" && milik.length === 1 && milik[0] && list.length && list.every((w) => w.id)) {
      const baru = { id: milik[0], stock: 0 };
      list.push(baru);
      mine.push(baru);
    }
    if (!mine.length) continue;
    const r: Result = { sku, platform: it.platform, warehouse: mine[0].id };
    try {
      if (!bolehUbah(it.platform)) throw new Error("ubah produk sedang dimatikan");
      const live = new Map<string, number>();
      for (const w of mine) live.set(w.id, await readStock(it.platform, it.itemId, it.modelId, w.id));
      const before = [...live.values()].reduce((n, x) => n + x, 0);
      const target = Math.max(0, hitung(before));
      // Cabang dengan >1 gudang: selisihnya ditaruh di gudang yang stoknya paling banyak.
      const next = live.get(mine[0].id)! + (target - before);
      if (next < 0) throw new Error("stok tersebar di beberapa gudang, ubah di Produk Master");
      if (next !== live.get(mine[0].id)) await writeStock(it.platform, it.itemId, it.modelId, mine[0].id, next);
      live.set(mine[0].id, next);
      const whStock = list.map((w) => ({ ...w, stock: live.get(w.id) ?? w.stock }));
      await prisma.marketplaceItem.update({ where: { id: it.id }, data: { whStock, stock: whStock.reduce((n, w) => n + w.stock, 0) } });
      Object.assign(r, { before, after: target });
    } catch (e) {
      r.error = e instanceof Error ? e.message : "gagal";
    }
    results.push(r);
  }
  return results;
}

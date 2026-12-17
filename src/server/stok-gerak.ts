// Kartu stok WMS. Masa transisi: angka stok yang tayang tetap di gudang marketplace cabang (Shopee & Tokopedia, stok cerminan).
// Gerak delta (transfer, terima, retur, opname) = baca stok terkini + qty; edit stok manual (PENYESUAIAN) = set angka. Saldo internal TIDAK pernah menimpa marketplace.
import { prisma } from "@/server/db";
import { tokoGudang } from "@/server/pos-catalog";
import { aturStokCabang, type Result } from "@/server/pos-stock";
import { dorongTotal, hubMulai, ubahStok } from "@/server/stok-hub";

export const JENIS: Record<string, string> = {
  TERIMA: "Barang masuk",
  TRANSFER_KELUAR: "Transfer keluar",
  TRANSFER_MASUK: "Transfer masuk",
  OPNAME: "Stock opname",
  RETUR_JUAL: "Retur penjualan",
  RETUR_BELI: "Retur ke supplier",
  PENYESUAIAN: "Penyesuaian",
  JUAL_POS: "Terjual (kasir)",
  JUAL_ONLINE: "Terjual (online)",
  BATAL_ONLINE: "Batal (online)",
};

// Tokopedia boleh gagal (owner: "tokopedia biarin aja yang penting semuanya live"): gerak dianggap gagal hanya bila
// tak ada listing yang berhasil, atau Shopee yang gagal.
// Stok Hub aktif: stok sudah benar di Hub; gagal = hanya bila Shopee / web menolak (tanpa listing = bukan gagal).
const isGagal = (rs: { platform: string; error?: string | null }[], hub = false) =>
  hub ? rs.some((r) => r.error && r.platform !== "TOKOPEDIA") : !rs.some((r) => !r.error) || rs.some((r) => r.error && r.platform !== "TOKOPEDIA");

type Dasar = { sku: string; nama?: string | null; branchId: string; jenis: string; refType?: string; refId?: string; userId?: string | null; catatan?: string | null };

/** Tulis gerak saja (stok marketplace sudah diubah di tempat lain, mis. kasir). */
export async function tulisGerak(g: Dasar & { qty: number; results: Result[]; sebelum?: number | null; sesudah?: number | null; hub?: boolean }) {
  const ok = g.results.find((r) => !r.error && r.before != null);
  return prisma.stokGerak.create({
    data: {
      sku: g.sku, nama: g.nama ?? null, branchId: g.branchId, qty: g.qty, jenis: g.jenis, refType: g.refType ?? null, refId: g.refId ?? null,
      sebelum: g.sebelum ?? ok?.before ?? null, sesudah: g.sesudah ?? ok?.after ?? null,
      sinkron: g.results.map((r) => ({ platform: r.platform, warehouse: r.warehouse, before: r.before ?? null, after: r.after ?? null, error: r.error ?? null })),
      gagal: isGagal(g.results, g.hub ?? !!(await hubMulai())), userId: g.userId ?? null, catatan: g.catatan ?? null,
    },
  });
}

/** Catat gerak + terapkan ke gudang marketplace cabang. qty = delta; set = angka absolut (hanya PENYESUAIAN). */
export async function catatGerak(g: Dasar & ({ qty: number; set?: undefined } | { set: number; qty?: undefined })) {
  if (await hubMulai()) {
    const s = await ubahStok(g.sku, g.branchId, g.set != null ? { set: g.set } : { qty: g.qty! });
    const results = await dorongTotal(g.sku);
    const gerak = await tulisGerak({ ...g, qty: s.sesudah - s.sebelum, results, ...s, hub: true });
    return { gerak, results, ok: !gerak.gagal };
  }
  const t = (await tokoGudang()).find((x) => x.id === g.branchId);
  const results = t?.keys.length ? await aturStokCabang(g.sku, t.keys, g.set != null ? () => g.set! : (b) => b + g.qty!) : [];
  const ok = results.find((r) => !r.error && r.before != null);
  const qty = g.set != null ? (ok ? (ok.after ?? 0) - (ok.before ?? 0) : 0) : g.qty!;
  const gerak = await tulisGerak({ ...g, qty, results, ...(g.set != null ? { sesudah: g.set } : {}) });
  return { gerak, results, ok: !!results.length && !results.some((r) => r.error) };
}

type Sinkron = { platform: string; warehouse: string; before: number | null; after: number | null; error: string | null }[];

/** Ulangi sinkron listing yang gagal dari 1 gerak (delta sama / angka opname sama). */
export async function ulangGerak(id: string) {
  const g = await prisma.stokGerak.findUnique({ where: { id } });
  if (!g || !g.gagal) return { ok: true, message: "Sudah tersinkron." };
  if (await hubMulai()) {
    // Stok Hub sudah benar; cukup kirim ulang total ke listing.
    const res = await dorongTotal(g.sku);
    const gagal = isGagal(res, true);
    await prisma.stokGerak.update({ where: { id }, data: { sinkron: res.map((r) => ({ platform: r.platform, warehouse: r.warehouse, before: r.before ?? null, after: r.after ?? null, error: r.error ?? null })), gagal } });
    return { ok: !gagal, message: gagal ? `Masih gagal: ${res.filter((r) => r.error).map((r) => `${r.platform} ${r.error}`).join(" · ")}` : "Sinkron berhasil." };
  }
  const t = (await tokoGudang()).find((x) => x.id === g.branchId);
  if (!t?.keys.length) return { ok: false, message: "Cabang ini belum punya gudang marketplace." };
  const lama = (g.sinkron as Sinkron | null) ?? [];
  // Coba ulang semua platform yang belum berhasil (termasuk yang dulu tak tercatat, mis. Shopee yang belum punya gudang cabang).
  const okPlat = new Set(lama.filter((r) => !r.error).map((r) => r.platform));
  const gagalPlat = ["SHOPEE", "TOKOPEDIA"].filter((p) => !okPlat.has(p));
  // Hanya PENYESUAIAN (edit stok manual) yang berupa angka absolut; gerak lain (termasuk OPNAME = fisik − snapshot) delta.
  const target = g.jenis === "PENYESUAIAN" ? g.sesudah : null;
  const res = gagalPlat.length ? await aturStokCabang(g.sku, t.keys, target != null ? () => target : (b) => b + g.qty, gagalPlat) : [];
  const baru: Sinkron = [
    ...lama.filter((r) => !r.error),
    ...res.map((r) => ({ platform: r.platform, warehouse: r.warehouse, before: r.before ?? null, after: r.after ?? null, error: r.error ?? null })),
  ];
  // Error lama platform yang dicoba ulang tapi kini tak punya listing cabang (mis. Tokopedia) tetap dicatat.
  for (const r of lama) if (r.error && !baru.some((x) => x.platform === r.platform)) baru.push(r);
  const gagal = isGagal(baru);
  await prisma.stokGerak.update({ where: { id }, data: { sinkron: baru, gagal } });
  return { ok: !gagal, message: gagal ? `Masih gagal: ${baru.filter((r) => r.error).map((r) => `${r.platform} ${r.error}`).join(" · ") || "tidak ada listing dengan gudang cabang ini"}` : "Sinkron berhasil." };
}

let semuaJalan = false;
/** Ulangi semua gerak gagal (latar belakang, satu per satu). */
export async function ulangSemuaGagal() {
  if (semuaJalan) return false;
  semuaJalan = true;
  void (async () => {
    try {
      for (const g of await prisma.stokGerak.findMany({ where: { gagal: true, jenis: { not: "JUAL_POS" } }, select: { id: true }, orderBy: { at: "asc" } }))
        await ulangGerak(g.id).catch((e) => console.error("ulang semua", g.id, e));
    } finally {
      semuaJalan = false;
    }
  })();
  return true;
}
export const ulangSemuaJalan = () => semuaJalan;

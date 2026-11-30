// Bantuan server WMS: katalog (cache singkat) + baca kode scan (barcode/SKU, EPC RFID, nama).
import { prisma } from "@/server/db";
import { buildCatalog, tokoGudang, type PosCatalogItem, type Toko } from "@/server/pos-catalog";
import { isEpc } from "@/lib/wms";

let cache: { at: number; toko: Toko[]; items: PosCatalogItem[]; byKey: Map<string, PosCatalogItem> } | null = null;
// ponytail: katalog penuh di-cache 60 detik di memori (sapu RFID = puluhan scan beruntun).
export async function katalogWms() {
  if (cache && Date.now() - cache.at < 60_000) return cache;
  const toko = await tokoGudang();
  const { items } = await buildCatalog(null, toko);
  cache = { at: Date.now(), toko, items, byKey: new Map(items.map((i) => [i.key, i])) };
  return cache;
}
export const lupakanKatalog = () => { cache = null; };

export type BarangWms = { sku: string; nama: string; img: string | null; harga: number; stok: Record<string, number> };
const keBarang = (i: PosCatalogItem): BarangWms => ({
  sku: i.sku,
  nama: i.variant && !i.name.includes(i.variant) ? `${i.name} · ${i.variant}` : i.name,
  img: i.img,
  harga: i.price,
  stok: Object.fromEntries(i.stocks.filter((s) => s.branchId).map((s) => [s.branchId!, s.stock])),
});

export type HasilScan = { barang: BarangWms; epc?: string } | { pilihan: BarangWms[] } | { error: string; epc?: string };

/** EPC → tag terpasang; barcode/SKU → barang; selain itu cari nama (maks 20). */
export async function bacaKode(raw: string): Promise<HasilScan> {
  const code = raw.trim();
  if (!code) return { error: "Kode kosong." };
  const { items, byKey } = await katalogWms();
  if (isEpc(code)) {
    const epc = code.toUpperCase();
    const tag = await prisma.rfidTag.findUnique({ where: { epc }, select: { sku: true } });
    if (!tag) return { error: "Tag belum dipasangkan ke barang (Pasangkan Tag).", epc };
    const it = byKey.get(tag.sku.toLowerCase());
    return it ? { barang: keBarang(it), epc } : { error: `Tag milik SKU ${tag.sku} yang tidak ada di Produk Master.`, epc };
  }
  const pas = byKey.get(code.toLowerCase());
  if (pas) return { barang: keBarang(pas) };
  const kata = code.toLowerCase().split(/\s+/);
  const cocok = items.filter((i) => kata.every((w) => `${i.name} ${i.variant ?? ""} ${i.sku}`.toLowerCase().includes(w))).slice(0, 20);
  return cocok.length ? { pilihan: cocok.map(keBarang) } : { error: `"${code}" tidak ketemu di Produk Master.` };
}

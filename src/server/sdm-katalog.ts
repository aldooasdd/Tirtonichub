import { prisma } from "@/server/db";
import { idDihapus } from "@/server/produk-accurate";

export type ModelToko = { nama: string; varian: number; jogja: number; solo: number; semarang: number; min: number; max: number };
export type KategoriToko = { key: string; label: string; model: ModelToko[] };

// Kata pertama nama Accurate → kategori. ponytail: heuristik nama; barang di luar daftar masuk "Lainnya".
const KAT: [string, RegExp][] = [
  ["Sepatu", /^sepatu/i], ["Raket", /^raket/i], ["Senar", /^senar/i], ["Bola", /^bola/i], ["Grip", /^(grip|overgrip)/i],
  ["Tas", /^tas/i], ["Pakaian", /^(baju|kaos|celana|rok|jaket|dress|polo|hoodie)/i], ["Aksesoris", /^(wristband|topi|damper|peredam|headband|visor|kaus kaki|kaos kaki|grommet)/i],
];

/** Model yang ada stoknya di toko, dikelompokkan per nama tanpa ukuran (" - 42"). */
export async function katalogToko(): Promise<KategoriToko[]> {
  const rows = await prisma.produkAccurate.findMany({ where: { aktif: true, id: { notIn: await idDihapus() } }, select: { name: true, harga: true, stok: true } });
  const m = new Map<string, ModelToko & { kat: string }>();
  for (const r of rows) {
    const st = (r.stok ?? {}) as Record<string, number>;
    const g = (k: string) => Object.entries(st).filter(([n]) => n.toLowerCase().includes(k)).reduce((a, [, v]) => a + Number(v || 0), 0);
    const [j, so, se] = [g("jogja"), g("solo"), g("semarang")];
    if (j + so + se <= 0) continue;
    const nama = r.name.replace(/\s+-\s+[^-]{1,12}$/, "").trim();
    const kat = KAT.find(([, re]) => re.test(nama))?.[0] ?? "Lainnya";
    const x = m.get(nama) ?? m.set(nama, { nama, kat, varian: 0, jogja: 0, solo: 0, semarang: 0, min: Infinity, max: 0 }).get(nama)!;
    x.varian++; x.jogja += j; x.solo += so; x.semarang += se;
    if (r.harga) { x.min = Math.min(x.min, r.harga); x.max = Math.max(x.max, r.harga); }
  }
  const out = new Map<string, KategoriToko>();
  for (const { kat, ...x } of m.values()) (out.get(kat) ?? out.set(kat, { key: kat.toLowerCase(), label: kat, model: [] }).get(kat)!).model.push({ ...x, min: Number.isFinite(x.min) ? x.min : 0 });
  const urut = [...KAT.map(([k]) => k), "Lainnya"];
  return [...out.values()].sort((a, b) => urut.indexOf(a.label) - urut.indexOf(b.label)).map((k) => ({ ...k, model: k.model.sort((a, b) => b.jogja + b.solo + b.semarang - (a.jogja + a.solo + a.semarang)) }));
}

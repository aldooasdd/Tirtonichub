import "server-only";
import { prisma } from "@/server/db";

// Harga toko kasir dari Accurate, disimpan di AkSetting "pos:harga" (tanpa tabel baru).
// ponytail: 1 JSON ±6.000 SKU + cache 2 menit; pindah ke tabel bila perlu riwayat harga.
export type HargaToko = { per: string; oleh: string; n: number; harga: Record<string, number> };
const KEY = "pos:harga";
let cache: { at: number; v: HargaToko | null } | null = null;

export async function hargaToko(): Promise<HargaToko | null> {
  if (cache && Date.now() - cache.at < 120_000) return cache.v;
  const r = await prisma.akSetting.findUnique({ where: { key: KEY } });
  const v = r ? (JSON.parse(r.value) as HargaToko) : null;
  cache = { at: Date.now(), v };
  return v;
}

export async function simpanHargaToko(v: HargaToko) {
  const value = JSON.stringify(v);
  await prisma.akSetting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
  cache = { at: Date.now(), v };
}

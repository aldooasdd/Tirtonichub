// Portal affiliator (/afiliasi): sesi sendiri (bukan sesi karyawan) + katalog produk yang dibuka Owner.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/server/db";
import { hashValue, randomToken } from "@/server/auth/hash";
import { loadProductGroups } from "@/server/marketplace/product-groups";
import { hargaAfiliator } from "@/lib/afiliasi";

const COOKIE = "afiliasi";
const TTL_HARI = 30;

export async function buatSesiAfiliator(afiliatorId: string) {
  const token = randomToken();
  await prisma.afiliatorSesi.create({ data: { afiliatorId, tokenHash: hashValue(token), expiresAt: new Date(Date.now() + TTL_HARI * 86_400_000) } });
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: TTL_HARI * 86_400 });
}

export async function hapusSesiAfiliator() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await prisma.afiliatorSesi.deleteMany({ where: { tokenHash: hashValue(token) } });
  jar.delete(COOKIE);
}

/** Affiliator yang login & AKTIF, atau null. */
export async function getAfiliator() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const s = await prisma.afiliatorSesi.findFirst({ where: { tokenHash: hashValue(token), expiresAt: { gt: new Date() } }, include: { afiliator: true } });
  return s && s.afiliator.status === "AKTIF" ? s.afiliator : null;
}

export async function requireAfiliator() {
  const a = await getAfiliator();
  if (!a) redirect("/afiliasi");
  return a;
}

export type VarianAfiliasi = { productId: string; variantId: string | null; label: string | null; hargaWeb: number; hargaAfiliator: number; stok: number };
export type ProdukAfiliasi = { key: string; nama: string; merek: string | null; gambar: string | null; diskon: number; foto: string[]; varian: VarianAfiliasi[] };

/** Produk yang dibuka untuk affiliator + varian web (harga & stok hasil sinkron tirtonic.com) + foto ril File Master. */
export async function katalogAfiliasi(): Promise<ProdukAfiliasi[]> {
  const atur = new Map((await prisma.afiliasiProduk.findMany()).map((a) => [a.produkKey, a.diskon]));
  if (!atur.size) return [];
  const groups = (await loadProductGroups()).filter((g) => atur.has(g.key));
  const webIds = groups.flatMap((g) => g.listings.filter((l) => l.platform === "WEBSITE").map((l) => l.itemId));
  const [items, foto] = await Promise.all([
    prisma.marketplaceItem.findMany({ where: { platform: "WEBSITE", deletedAt: null, itemId: { in: webIds } }, orderBy: [{ variant: "asc" }] }),
    prisma.fotoRil.findMany({ where: { produkKey: { in: groups.map((g) => g.key) } }, orderBy: { createdAt: "desc" }, select: { produkKey: true, key: true } }),
  ]);
  return groups
    .map((g) => {
      const diskon = atur.get(g.key) ?? 0;
      const ids = new Set(g.listings.filter((l) => l.platform === "WEBSITE").map((l) => l.itemId));
      return {
        key: g.key,
        nama: g.title,
        merek: g.brand,
        gambar: g.image,
        diskon,
        foto: foto.filter((f) => f.produkKey === g.key).map((f) => f.key),
        varian: items
          .filter((i) => ids.has(i.itemId))
          .map((i) => ({ productId: i.itemId, variantId: i.modelId || null, label: i.variant, hargaWeb: i.price, hargaAfiliator: hargaAfiliator(i.price, diskon), stok: i.stock })),
      };
    })
    .sort((a, b) => a.nama.localeCompare(b.nama));
}

/** Status pesanan web berubah (job 5 menit). Barang sampai (DELIVERED) → komisi jadi saldo yang bisa ditarik + WA ke affiliator (sekali). */
export async function sinkronStatusAfiliasi(kode: string, status: string) {
  const r = await prisma.afiliasiPesanan.updateMany({ where: { kode, NOT: { status } }, data: { status } });
  if (!r.count || status !== "DELIVERED") return;
  const p = await prisma.afiliasiPesanan.findUnique({ where: { kode }, include: { afiliator: true } });
  if (!p) return;
  const { sendGowa } = await import("@/server/wa");
  await sendGowa(p.afiliator.waNumber, `✅ Komisi Rp${p.untung.toLocaleString("id-ID")} siap ditarik — pesanan ${p.invoice} (${p.nama}) sudah sampai. Withdraw di portal affiliator.`).catch(() => false);
}

/** Transfer pelanggan disetujui (Yupi balas "masuk" / Cek Transfer) → komisi tercatat (tertahan) + WA. Bisa ditarik setelah barang sampai. */
export async function komisiMasuk(kode: string) {
  const r = await prisma.afiliasiPesanan.updateMany({ where: { kode, status: "PENDING" }, data: { status: "PAID" } });
  if (!r.count) return;
  const p = await prisma.afiliasiPesanan.findUnique({ where: { kode }, include: { afiliator: true } });
  if (!p) return;
  const { sendGowa } = await import("@/server/wa");
  await sendGowa(p.afiliator.waNumber, `💰 Komisi masuk Rp${p.untung.toLocaleString("id-ID")} — pesanan ${p.invoice} (${p.nama}) sudah dibayar. Komisi bisa ditarik setelah barang sampai ke pelanggan.`).catch(() => false);
}

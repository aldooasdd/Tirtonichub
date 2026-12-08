import { requireMedia } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { loadProductGroups } from "@/server/marketplace/product-groups";
import { FileMasterClient } from "@/components/file-master/file-master-client";

/** Media upload foto ril untuk produk yang dibuka ke affiliator (disimpan di File Master → tampil di portal affiliator). */
export default async function FotoAfiliasiPage() {
  await requireMedia();
  const [groups, buka, fotos] = await Promise.all([
    loadProductGroups(),
    prisma.afiliasiProduk.findMany({ select: { produkKey: true } }),
    prisma.fotoRil.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, produkKey: true, key: true } }),
  ]);
  const keys = new Set(buka.map((b) => b.produkKey));
  const byKey = new Map<string, { id: string; key: string }[]>();
  for (const f of fotos) byKey.set(f.produkKey, [...(byKey.get(f.produkKey) ?? []), { id: f.id, key: f.key }]);
  const produk = groups
    .filter((g) => keys.has(g.key))
    .map((g) => ({ key: g.key, nama: g.title, image: g.image, fotos: byKey.get(g.key) ?? [] }))
    .sort((a, b) => a.nama.localeCompare(b.nama));
  return <FileMasterClient produk={produk} judul="Foto Afiliasi" ket="Foto ril produk yang dijual affiliator — langsung bisa diunduh di portal affiliator." />;
}

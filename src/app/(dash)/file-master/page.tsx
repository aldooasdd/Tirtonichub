import { requireAuth } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { loadProductGroups } from "@/server/marketplace/product-groups";
import { FileMasterClient } from "@/components/file-master/file-master-client";

export default async function FileMasterPage() {
  await requireAuth();
  const [groups, fotos] = await Promise.all([
    loadProductGroups(),
    prisma.fotoRil.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, produkKey: true, key: true } }),
  ]);
  const byKey = new Map<string, { id: string; key: string }[]>();
  for (const f of fotos) byKey.set(f.produkKey, [...(byKey.get(f.produkKey) ?? []), { id: f.id, key: f.key }]);
  const produk = groups
    .filter((g) => g.listings.some((l) => !l.demo))
    .map((g) => ({ key: g.key, nama: g.title, image: g.image, fotos: byKey.get(g.key) ?? [] }))
    .sort((a, b) => a.nama.localeCompare(b.nama));
  return <FileMasterClient produk={produk} />;
}

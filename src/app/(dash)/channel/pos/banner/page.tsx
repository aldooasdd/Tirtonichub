import { requireMenu } from "@/server/auth/akses";
import { prisma } from "@/server/db";
import { PosCampaigns } from "@/components/pos/pos-campaigns";

/** Banner layar depan kasir (layar pembeli iMin) — untuk tim Studio tanpa akses data penjualan POS. */
export default async function BannerPosPage() {
  await requireMenu("pos-banner");
  const [branches, campaigns] = await Promise.all([prisma.branch.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }), prisma.posCampaign.findMany({ orderBy: { createdAt: "desc" } })]);
  const nama = new Map(branches.map((b) => [b.id, b.name]));
  return (
    <div className="space-y-6">
      <h1 className="text-24 font-semibold">Banner Layar POS</h1>
      <PosCampaigns
        branches={branches.filter((b) => !/office/i.test(b.name))}
        campaigns={campaigns.map((c) => ({ id: c.id, title: c.title, url: `/api/file?key=${encodeURIComponent(c.mediaKey)}`, isVideo: c.isVideo, branch: c.branchId ? (nama.get(c.branchId) ?? "Cabang terhapus") : "Semua cabang", active: c.active }))}
      />
    </div>
  );
}

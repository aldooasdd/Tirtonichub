import { prisma } from "@/server/db";
import { requireMenu, aksesSaya } from "@/server/auth/akses";
import { OWNER } from "@/lib/akses";
import { loadProductGroups } from "@/server/marketplace/product-groups";
import { wibKey } from "@/server/push/logic";
import { TEMA } from "@/lib/status-wa";
import { ModeLihat } from "@/components/channel/mode-lihat";
import { StatusWaClient, BahanForm, BahanList } from "@/components/channel/status-wa-client";

/** Status WA harian: 10 konten per Order Specialist (disusun 07.30 WIB), unduh gambar 9:16 + salin caption, tandai sudah upload. */
export default async function StatusWaPage({ searchParams }: { searchParams: Promise<{ os?: string }> }) {
  const ctx = await requireMenu("status-wa", "view");
  const sp = await searchParams;
  const kelola = (await aksesSaya())["status-wa"] === "manage";
  const owner = ctx.allRoles.some((r) => (OWNER as string[]).includes(r));
  // OS hanya melihat paketnya sendiri; Owner/Studio memilih OS.
  const daftar = await prisma.user.findMany({ where: { isActive: true, roles: { some: { role: { code: "ORDER_SPECIALIST" } } } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true } });
  const osSaja = ctx.allRoles.includes("ORDER_SPECIALIST") && !owner;
  const os = osSaja ? daftar.find((u) => u.id === ctx.userId) : daftar.find((u) => u.id === sp.os) ?? daftar[0];
  const tanggal = wibKey(new Date());
  const [paket, materi, groups] = await Promise.all([
    os
      ? prisma.statusPaket.findUnique({ where: { tanggal_userId: { tanggal, userId: os.id } }, include: { items: { orderBy: { urutan: "asc" } } } })
      : null,
    prisma.statusMateri.findMany({ where: { aktif: true }, orderBy: { createdAt: "desc" } }),
    kelola ? loadProductGroups() : Promise.resolve([]),
  ]);
  const oleh = paket?.postedById ? (await prisma.user.findUnique({ where: { id: paket.postedById }, select: { fullName: true } }))?.fullName ?? null : null;
  const produk = groups.filter((g) => g.listings.some((l) => l.platform === "WEBSITE" && !l.demo)).map((g) => ({ key: g.key, nama: g.title }));
  const tema = TEMA[new Date(`${tanggal}T00:00:00Z`).getUTCDay()].nama;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-24 font-semibold">
          Status WA
          <ModeLihat on={!kelola} />
        </h1>
        <p className="text-14 text-muted-foreground">
          Paket {tanggal} · tema {tema}. Unduh gambar, salin caption, posting sebelum 10.00, lalu tekan Sudah upload. Pengingat WA jam 08.00 dan 11.00.
        </p>
      </div>
      {!osSaja && daftar.length > 1 && (
        <form className="flex flex-wrap gap-2">
          {daftar.map((u) => (
            <button key={u.id} name="os" value={u.id} className={`h-9 rounded-md border px-3 text-14 ${u.id === os?.id ? "bg-primary text-primary-foreground" : ""}`}>
              {u.fullName}
            </button>
          ))}
        </form>
      )}
      {!os && <p className="rounded-lg border p-4 text-14 text-muted-foreground">Belum ada Order Specialist aktif.</p>}
      {os && (
        <StatusWaClient
          userId={os.id}
          kelola={kelola}
          paket={paket ? { id: paket.id, postedAt: paket.postedAt?.toISOString() ?? null, oleh, items: paket.items.map(({ id, jenis, label, judul, harga, hargaCoret, foto, caption }) => ({ id, jenis, label, judul, harga, hargaCoret, adaFoto: !!foto, caption })) } : null}
        />
      )}
      <section className="space-y-3 rounded-lg border p-4">
        <div>
          <h2 className="text-16 font-semibold">Bahan</h2>
          <p className="text-13 text-muted-foreground">Promo, paket hemat & cuci gudang diisi Owner (otomatis dianggap disetujui). Testimoni & tips diisi Studio/Order Specialist. Bahan aktif ikut disusun mulai paket berikutnya.</p>
        </div>
        <BahanList bahan={materi.map((m) => ({ id: m.id, jenis: m.jenis, judul: m.judul, isi: m.isi, harga: m.harga, akhir: m.akhir?.toISOString().slice(0, 10) ?? null }))} kelola={kelola} owner={owner} />
        {kelola && <BahanForm owner={owner} produk={produk} />}
      </section>
    </div>
  );
}

import Link from "next/link";
import { prisma } from "@/server/db";
import { requireMenu } from "@/server/auth/akses";
import { loadProductGroups } from "@/server/marketplace/product-groups";
import { Pendaftar, ProdukAfiliasiAdmin, Withdraw } from "@/components/afiliasi/admin";
import { STATUS_AFILIASI } from "@/lib/afiliasi";

export const dynamic = "force-dynamic";
const rp = (n: number) => "Rp" + n.toLocaleString("id-ID");
const tgl = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
const TAB = [
  { key: "pendaftar", label: "Pendaftar" },
  { key: "produk", label: "Produk & Diskon" },
  { key: "withdraw", label: "Withdraw" },
  { key: "pesanan", label: "Pesanan" },
] as const;

/** Owner: setujui affiliator, pilih produk + diskon khusus affiliator, pantau pesanan & keuntungan affiliator. */
export default async function AfiliatorPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireMenu("afiliator", "view");
  const tab = (await searchParams).tab ?? "pendaftar";
  const [menunggu, wd] = await Promise.all([prisma.afiliator.count({ where: { status: "PENDING" } }), prisma.afiliasiWithdraw.count({ where: { status: "MENUNGGU" } })]);
  return (
    <div className="space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-20 font-semibold">Afiliator</h1>
        <p className="text-14 text-muted-foreground">
          Portal affiliator: <a href="https://portal.tirtonichub.com" target="_blank" rel="noreferrer" className="underline">portal.tirtonichub.com</a> (daftar & masuk). Affiliator jual di atas harga affiliator; selisihnya keuntungan mereka.
        </p>
      </div>
      <div className="flex gap-1 border-b">
        {TAB.map((t) => (
          <Link key={t.key} href={`?tab=${t.key}`} className={`-mb-px border-b-2 px-3 py-2 text-14 font-semibold ${tab === t.key ? "border-primary" : "border-transparent text-muted-foreground"}`}>
            {t.label}{t.key === "pendaftar" && menunggu > 0 ? ` (${menunggu})` : ""}{t.key === "withdraw" && wd > 0 ? ` (${wd})` : ""}
          </Link>
        ))}
      </div>
      {tab === "pendaftar" && <TabPendaftar />}
      {tab === "produk" && <TabProduk />}
      {tab === "withdraw" && <TabWithdraw />}
      {tab === "pesanan" && <TabPesanan />}
    </div>
  );
}

async function TabPendaftar() {
  const rows = await prisma.afiliator.findMany({ orderBy: { createdAt: "desc" } });
  const urut = [...rows].sort((a, b) => Number(b.status === "PENDING") - Number(a.status === "PENDING"));
  return <Pendaftar rows={urut.map((r) => ({ id: r.id, nama: r.nama, alamat: r.alamat, waNumber: r.waNumber, bank: r.bank, noRekening: r.noRekening, status: r.status, createdAt: tgl(r.createdAt) }))} />;
}

async function TabProduk() {
  const [groups, atur] = await Promise.all([loadProductGroups(), prisma.afiliasiProduk.findMany()]);
  const m = new Map(atur.map((a) => [a.produkKey, a.diskon]));
  const rows = groups
    .map((g) => ({ key: g.key, nama: g.title, merek: g.brand, gambar: g.image, diWeb: g.listings.some((l) => l.platform === "WEBSITE"), buka: m.has(g.key), diskon: m.get(g.key) ?? 0 }))
    .sort((a, b) => a.nama.localeCompare(b.nama));
  return <ProdukAfiliasiAdmin rows={rows} />;
}

async function TabPesanan() {
  const rows = await prisma.afiliasiPesanan.findMany({ orderBy: { createdAt: "desc" }, take: 500, include: { afiliator: { select: { nama: true, bank: true, noRekening: true } } } });
  if (!rows.length) return <p className="text-14 text-muted-foreground">Belum ada pesanan affiliator.</p>;
  return (
    <div className="divide-y rounded-lg border">
      {rows.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3 text-14">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{r.invoice} · {r.nama}</p>
            <p className="text-12 text-muted-foreground">{r.afiliator.nama} ({r.afiliator.bank} {r.afiliator.noRekening}) · {tgl(r.createdAt)}</p>
          </div>
          <span className="rounded-full bg-muted px-2 py-0.5 text-12 font-semibold">{STATUS_AFILIASI[r.status] ?? r.status}</span>
          <span className="tabular-nums">{rp(r.subtotal)}</span>
          <span className="tabular-nums font-semibold text-success">untung {rp(r.untung)}</span>
          {r.dibayarAt && <span className="text-12 text-muted-foreground">ditransfer</span>}
        </div>
      ))}
    </div>
  );
}

async function TabWithdraw() {
  const rows = await prisma.afiliasiWithdraw.findMany({ orderBy: { createdAt: "desc" }, take: 200, include: { afiliator: { select: { nama: true, waNumber: true, bank: true, noRekening: true } } } });
  const urut = [...rows].sort((a, b) => Number(b.status === "MENUNGGU") - Number(a.status === "MENUNGGU"));
  return (
    <Withdraw
      rows={urut.map((w) => ({
        id: w.id, nama: w.afiliator.nama, wa: w.afiliator.waNumber, rekening: `${w.afiliator.bank} ${w.afiliator.noRekening}`,
        jumlah: w.jumlah, status: w.status, catatan: w.catatan, tanggal: tgl(w.createdAt), diputus: w.diputusAt ? tgl(w.diputusAt) : null,
      }))}
    />
  );
}

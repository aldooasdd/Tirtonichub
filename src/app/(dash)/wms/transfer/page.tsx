import Link from "next/link";
import { requireWms } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { tokoGudang } from "@/server/pos-catalog";
import { STATUS_TRF } from "@/lib/wms";

const wib = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "short", timeStyle: "short" });

/** Daftar transfer antar cabang. Cabang tujuan lihat "perlu diterima" di atas. */
export default async function TransferPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const ctx = await requireWms();
  const { s } = await searchParams;
  const [toko, me] = await Promise.all([tokoGudang(), prisma.user.findUnique({ where: { id: ctx.userId }, select: { branchId: true } })]);
  const nama = new Map(toko.map((t) => [t.id, t.label]));
  const list = await prisma.transfer.findMany({
    where: s && STATUS_TRF[s] ? { status: s } : {},
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { items: { select: { qtyKirim: true } } },
  });
  const tunggu = list.filter((t) => t.status === "DIKIRIM" && (!me?.branchId || t.keId === me.branchId));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-24 font-semibold">Transfer Cabang</h1>
          <p className="text-14 text-muted-foreground">Kirim barang antar cabang. Stok asal dipotong saat dikirim, stok tujuan bertambah saat diterima.</p>
        </div>
        <Link href="/wms/transfer/baru" className="h-10 rounded-md bg-primary px-4 py-2 text-14 font-medium text-primary-foreground">+ Transfer baru</Link>
      </div>
      {tunggu.length > 0 && (
        <p className="rounded-md border border-warning bg-warning/10 p-3 text-14">
          <b>{tunggu.length} transfer perlu diterima</b>{me?.branchId ? ` di ${nama.get(me.branchId) ?? "cabangmu"}` : ""}: {tunggu.map((t) => <Link key={t.id} href={`/wms/transfer/${t.id}`} className="ml-1 text-primary underline">{t.no}</Link>)}
        </p>
      )}
      <div className="flex flex-wrap gap-1 text-12">
        <Link href="/wms/transfer" className={`rounded-md border px-2 py-1 ${!s ? "bg-muted font-medium" : ""}`}>Semua</Link>
        {Object.entries(STATUS_TRF).map(([k, v]) => <Link key={k} href={`/wms/transfer?s=${k}`} className={`rounded-md border px-2 py-1 ${s === k ? "bg-muted font-medium" : ""}`}>{v.label}</Link>)}
      </div>
      <div className="divide-y rounded-lg border bg-card text-14">
        {!list.length && <p className="p-4 text-center text-muted-foreground">Belum ada transfer.</p>}
        {list.map((t) => (
          <Link key={t.id} href={`/wms/transfer/${t.id}`} className="flex flex-wrap items-center gap-3 p-3 hover:bg-muted">
            <span className="font-medium">{t.no}</span>
            <span>{nama.get(t.dariId) ?? "?"} → {nama.get(t.keId) ?? "?"}</span>
            <span className="text-muted-foreground">{t.items.reduce((n, i) => n + i.qtyKirim, 0)} pcs · {t.items.length} SKU</span>
            <span className="text-12 text-muted-foreground">{wib(t.createdAt)}</span>
            <span className={`ml-auto rounded px-2 py-0.5 text-12 ${STATUS_TRF[t.status]?.cls}`}>{STATUS_TRF[t.status]?.label ?? t.status}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

import Link from "next/link";
import type { Prisma } from "@/generated/prisma";
import { prisma } from "@/server/db";
import { requireMenu } from "@/server/auth/akses";
import { fmtWIB } from "@/lib/datetime";
import { statusLabel } from "@/lib/channel-status";

const TOKO: Record<string, string> = { WEBSITE: "Tirtonic.com", SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia" };
const SELESAI = ["COMPLETED", "CANCELLED", "CANCEL", "IN_CANCEL", "TO_RETURN"];
const rupiah = (n: number) => "Rp " + new Intl.NumberFormat("id-ID").format(n);
type SP = { f?: string; toko?: string; q?: string };
type Baris = { name: string; qty: number; po?: boolean };

/** Daftar PO (Order Specialist): pembeli Pre-Order dari Tirtonic.com (pesanan PO-…), Shopee & Tokopedia (listing Pre-Order). */
export default async function DaftarPoPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireMenu("daftar-po", "view");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const semua = sp.f === "semua";
  const where: Prisma.MarketplaceOrderWhereInput = {
    OR: [{ platform: "WEBSITE", orderSn: { startsWith: "PO-" } }, { platform: { in: ["SHOPEE", "TOKOPEDIA"] }, items: { array_contains: [{ po: true }] } }],
    ...(sp.toko && TOKO[sp.toko] ? { platform: sp.toko } : {}),
    ...(semua ? {} : { status: { notIn: SELESAI } }),
    ...(q ? { AND: [{ OR: [{ orderSn: { contains: q, mode: "insensitive" } }, { recipient: { contains: q, mode: "insensitive" } }, { buyer: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }] }] } : {}),
  };
  // ponytail: maks 500 terbaru; tambah halaman kalau PO aktif lebih banyak.
  const rows = await prisma.marketplaceOrder.findMany({ where, orderBy: { orderedAt: "desc" }, take: 500 });
  const qs = (o: Partial<SP>) => "?" + new URLSearchParams(Object.entries({ f: sp.f, toko: sp.toko, q, ...o }).filter(([, v]) => v) as [string, string][]).toString();
  const chip = (aktif: boolean) => `rounded-md border px-3 py-1.5 text-14 ${aktif ? "border-primary text-primary" : ""}`;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-24 font-semibold">Daftar PO</h1>
        <p className="text-14 text-muted-foreground">Pembeli Pre-Order dari Tirtonic.com, Shopee, dan Tokopedia.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={qs({ f: undefined })} className={chip(!semua)}>Belum selesai</Link>
        <Link href={qs({ f: "semua" })} className={chip(semua)}>Semua</Link>
        <span className="mx-1 border-l" />
        <Link href={qs({ toko: undefined })} className={chip(!sp.toko)}>Semua toko</Link>
        {Object.entries(TOKO).map(([k, v]) => <Link key={k} href={qs({ toko: k })} className={chip(sp.toko === k)}>{v}</Link>)}
      </div>
      <form className="flex gap-2">
        {sp.f && <input type="hidden" name="f" value={sp.f} />}
        {sp.toko && <input type="hidden" name="toko" value={sp.toko} />}
        <input name="q" defaultValue={q} placeholder="Cari no. pesanan, nama, atau HP" aria-label="Cari PO" className="h-9 min-w-[220px] flex-1 rounded-md border bg-background px-3 text-14" />
        <button type="submit" className="h-9 rounded-md bg-primary px-4 text-14 font-medium text-primary-foreground">Cari</button>
      </form>
      <p className="text-14 text-muted-foreground">{rows.length} pesanan PO</p>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full min-w-[900px] text-14">
          <thead className="text-muted-foreground">
            <tr className="[&>th]:p-3 [&>th]:text-left">
              <th>Tanggal</th><th>Toko</th><th>Pembeli</th><th>Barang PO</th><th className="text-right">Total</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => {
              const items = (o.items as Baris[]).filter((i) => o.platform === "WEBSITE" || i.po);
              return (
                <tr key={o.id} className="border-t align-top [&>td]:p-3">
                  <td className="whitespace-nowrap">{fmtWIB(o.orderedAt)}<span className="block font-mono text-12 text-muted-foreground">{o.orderSn}</span></td>
                  <td>{TOKO[o.platform] ?? o.platform}</td>
                  <td>{o.recipient ?? o.buyer ?? "–"}{o.phone && <span className="block text-12 text-muted-foreground">{o.phone}</span>}</td>
                  <td>{items.map((i, k) => <span key={k} className="block">{i.qty}× {i.name}</span>)}</td>
                  <td className="text-right tabular-nums">{rupiah(o.total)}</td>
                  <td>{statusLabel(o.status)}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">Belum ada pesanan PO.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

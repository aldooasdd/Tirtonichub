import { requireOnlineSales } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { fmtWIB } from "@/lib/datetime";
import { websitePoRefs } from "@/server/marketplace/website";

export const dynamic = "force-dynamic";

type Item = { name?: string; qty?: number; price?: number; image?: string | null };
const rupiah = (n: number) => "Rp " + new Intl.NumberFormat("id-ID").format(n);
const PLAT: Record<string, string> = { SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia", WEBSITE: "Website", BLIBLI: "Blibli" };
const TAG: Record<string, string> = { SHOPEE: "bg-orange-100 text-orange-700", TOKOPEDIA: "bg-emerald-100 text-emerald-700", WEBSITE: "bg-sky-100 text-sky-700" };
const HARI = 120; // ponytail: transaksi PO 120 hari terakhir, tanpa paging — tambah filter tanggal bila daftar kepanjangan

/** Daftar Pre-Order (Order Specialist): transaksi PO semua marketplace + produk yang di-PO-kan.
 *  Produk PO = listing Shopee yang di-export sebagai PO ke tirtonic.com (po-refs); transaksi = pesanan yang barangnya produk itu, + semua pesanan PO website. */
export default async function PreOrderPage() {
  await requireOnlineSales();
  const refs = await websitePoRefs().catch(() => [] as string[]);
  const ids = refs.filter((r) => r.startsWith("SHOPEE:")).map((r) => r.slice(7));
  const shopee = await prisma.marketplaceItem.findMany({ where: { platform: "SHOPEE", itemId: { in: ids }, deletedAt: null }, orderBy: { modelId: "asc" } });
  const nama = (it: (typeof shopee)[number]) => (it.localName ?? (it.variant && it.name.endsWith(` - ${it.variant}`) ? it.name.slice(0, -(it.variant.length + 3)) : it.name)).trim();
  const produk = [...new Set(shopee.map(nama))].sort();
  const kunci = produk.map((p) => p.toLowerCase());
  const milikPo = (n: string) => kunci.some((k) => n.toLowerCase().startsWith(k));

  // Listing produk PO di semua marketplace (nama sama).
  const listing = produk.length
    ? await prisma.marketplaceItem.findMany({ where: { deletedAt: null, OR: produk.flatMap((p) => [{ name: { startsWith: p, mode: "insensitive" as const } }, { localName: { equals: p, mode: "insensitive" as const } }]) }, select: { platform: true, name: true, localName: true, stock: true, price: true } })
    : [];
  const perProduk = produk.map((p) => {
    const ls = listing.filter((l) => (l.localName ?? l.name).toLowerCase().startsWith(p.toLowerCase()));
    const plat = [...new Set(ls.map((l) => l.platform))].map((pl) => ({ pl, stok: ls.filter((l) => l.platform === pl).reduce((n, l) => n + l.stock, 0) }));
    return { nama: p, plat, harga: Math.min(...ls.map((l) => l.price).filter((x) => x > 0)) };
  });

  const sejak = new Date(Date.now() - HARI * 86_400_000);
  // saring di DB dulu (nama produk PO di items / no. PO website), baru cocokkan persis di bawah
  const pola = produk.map((p) => `%${p.replace(/[%_\\]/g, "\\$&")}%`);
  const cocok = await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM "MarketplaceOrder" WHERE "orderedAt" >= ${sejak} AND "shopId" <> 'demo' AND (("platform" = 'WEBSITE' AND "orderSn" LIKE 'PO-%') OR items::text ILIKE ANY(${pola}::text[]))`;
  const os = await prisma.marketplaceOrder.findMany({ where: { id: { in: cocok.map((r) => r.id) } }, orderBy: { orderedAt: "desc" } });
  const trx = os.filter((o) => (o.platform === "WEBSITE" && o.orderSn.startsWith("PO-")) || ((o.items as Item[] | null) ?? []).some((i) => milikPo(i.name ?? "")));
  const qty = trx.reduce((n, o) => n + ((o.items as Item[] | null) ?? []).filter((i) => o.platform === "WEBSITE" || milikPo(i.name ?? "")).reduce((m, i) => m + (i.qty ?? 1), 0), 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-24 font-semibold">Pre-Order</h1>
        <p className="text-14 text-muted-foreground">Transaksi pre-order dari semua marketplace ({HARI} hari terakhir): {trx.length} pesanan, {qty} barang.</p>
      </div>

      <section className="space-y-2">
        <h2 className="text-18 font-semibold">Transaksi</h2>
        {!trx.length && <p className="text-14 text-muted-foreground">Belum ada transaksi pre-order.</p>}
        <div className="space-y-2">
          {trx.map((o) => {
            const items = (o.items as Item[] | null) ?? [];
            return (
              <div key={o.id} className="rounded-lg border bg-card p-3 text-14">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded px-1.5 py-0.5 text-12 font-medium ${TAG[o.platform] ?? "bg-muted"}`}>{PLAT[o.platform] ?? o.platform}</span>
                    <span className="font-mono text-12">{o.orderSn}</span>
                    <span className="rounded border px-1.5 py-0.5 text-12">{o.status}</span>
                  </div>
                  <span className="text-12 text-muted-foreground">{fmtWIB(o.orderedAt)}</span>
                </div>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <div className="space-y-0.5">
                    <p className="font-medium">{o.recipient ?? o.buyer ?? "-"}</p>
                    {o.phone && <p className="text-12 text-muted-foreground">{o.phone}</p>}
                    {o.address && <p className="text-12 text-muted-foreground">{o.address}</p>}
                    {o.buyerNote && <p className="text-12">Catatan: {o.buyerNote}</p>}
                  </div>
                  <div className="space-y-1">
                    {items.map((i, k) => (
                      <div key={k} className={`flex items-start justify-between gap-3 ${o.platform !== "WEBSITE" && !milikPo(i.name ?? "") ? "opacity-50" : ""}`}>
                        <span>{i.qty ?? 1}× {i.name}</span>
                        <span className="whitespace-nowrap tabular-nums">{rupiah((i.price ?? 0) * (i.qty ?? 1))}</span>
                      </div>
                    ))}
                    <div className="flex justify-between border-t pt-1 font-medium"><span>Total</span><span className="tabular-nums">{rupiah(o.total)}</span></div>
                    <p className="text-12 text-muted-foreground">
                      {[o.payment, o.courier, o.trackingNo ? `Resi ${o.trackingNo}` : null].filter(Boolean).join(" · ") || "-"}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-18 font-semibold">Produk pre-order</h2>
        {!perProduk.length && <p className="text-14 text-muted-foreground">Belum ada produk pre-order. Export listing Shopee sebagai PO dari Produk Master.</p>}
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-14">
            <tbody>
              {perProduk.map((p) => (
                <tr key={p.nama} className="border-t first:border-t-0 [&>td]:p-3">
                  <td className="font-medium">{p.nama}</td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {p.plat.map((x) => <span key={x.pl} className={`rounded px-1.5 py-0.5 text-12 font-medium ${TAG[x.pl] ?? "bg-muted"}`}>{PLAT[x.pl] ?? x.pl} · {x.stok}</span>)}
                    </div>
                  </td>
                  <td className="whitespace-nowrap text-right tabular-nums">{Number.isFinite(p.harga) ? rupiah(p.harga) : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

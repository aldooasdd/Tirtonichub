import Link from "next/link";
import { requireWms } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { katalogWms } from "@/server/wms";
import { DEMO } from "@/server/marketplace/sync";
import { CetakButton } from "@/components/wms/cetak";
import { CekPacking, type OrderPack } from "@/components/wms/packing";

const SIAP = ["AWAITING_SHIPMENT", "READY_TO_SHIP", "RETRY_SHIP", "PROCESSED", "AWAITING_COLLECTION"];
const PLAT: Record<string, string> = { SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia", WEBSITE: "Tirtonic.com", BLIBLI: "Blibli" };
type Item = { name: string; sku: string | null; qty: number; image?: string | null };

/** Picklist + cek packing pesanan marketplace yang siap dikirim. Alur kirim/resi marketplace tidak diubah. */
export default async function PackingPage({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  await requireWms();
  const { v } = await searchParams;
  const [orders, { toko, byKey }] = await Promise.all([
    prisma.marketplaceOrder.findMany({ where: { status: { in: SIAP }, shopId: { not: DEMO } }, orderBy: { orderedAt: "asc" }, take: 300 }),
    katalogWms(),
  ]);
  const packed = await prisma.packingCek.findMany({ where: { orderSn: { in: orders.map((o) => o.orderSn) } }, select: { platform: true, orderSn: true } });
  const sudah = new Set(packed.map((p) => `${p.platform}:${p.orderSn}`));
  // SKU marketplace → SKU Tirtonichub (localSku) supaya cocok dengan barcode/tag.
  const mpSku = [...new Set(orders.flatMap((o) => (o.items as Item[]).map((i) => i.sku?.trim()).filter(Boolean) as string[]))];
  const peta = new Map(
    (await prisma.marketplaceItem.findMany({ where: { sku: { in: mpSku }, localSku: { not: null } }, select: { sku: true, localSku: true } }))
      .filter((m) => m.localSku)
      .map((m) => [m.sku!.toLowerCase(), m.localSku!]),
  );
  const list: OrderPack[] = orders.map((o) => ({
    platform: o.platform, orderSn: o.orderSn, resi: o.trackingNo, buyer: o.recipient ?? o.buyer, kurir: o.courier, packed: sudah.has(`${o.platform}:${o.orderSn}`),
    items: (o.items as Item[]).map((i) => ({ sku: i.sku ? (peta.get(i.sku.trim().toLowerCase()) ?? i.sku.trim()) : null, nama: i.name, qty: i.qty })),
  }));
  const belum = list.filter((o) => !o.packed);

  // Picklist: total per SKU dari pesanan yang belum di-pack + stok per cabang.
  const pick = new Map<string, { sku: string | null; nama: string; qty: number; order: number }>();
  for (const o of belum)
    for (const i of o.items) {
      const k = i.sku?.toLowerCase() ?? `nama:${i.nama}`;
      const p = pick.get(k) ?? { sku: i.sku, nama: byKey.get(i.sku?.toLowerCase() ?? "")?.name ?? i.nama, qty: 0, order: 0 };
      p.qty += i.qty;
      p.order += 1;
      pick.set(k, p);
    }
  const rows = [...pick.values()].sort((a, b) => a.nama.localeCompare(b.nama));
  const cab = toko.filter((t) => t.keys.length);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2 print:hidden">
        <div>
          <h1 className="text-24 font-semibold">Packing</h1>
          <p className="text-14 text-muted-foreground">{belum.length} pesanan siap dikirim belum dicek, {list.length - belum.length} sudah. Scan isi paket sebelum dikemas supaya tidak salah kirim.</p>
        </div>
        <div className="flex gap-1 text-14">
          <Link href="/wms/packing" className={`rounded-md border px-3 py-1.5 ${v !== "pick" ? "bg-muted font-medium" : ""}`}>Cek packing</Link>
          <Link href="/wms/packing?v=pick" className={`rounded-md border px-3 py-1.5 ${v === "pick" ? "bg-muted font-medium" : ""}`}>Picklist</Link>
        </div>
      </div>
      {v === "pick" ? (
        <div className="space-y-2">
          <div className="flex items-center gap-2"><h2 className="text-18 font-semibold">Picklist {belum.length} pesanan</h2><CetakButton /></div>
          <table className="w-full rounded-lg border bg-card text-14">
            <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2 font-normal">Barang</th><th className="p-2 font-normal">SKU</th><th className="p-2 text-right font-normal">Ambil</th>{cab.map((c) => <th key={c.id} className="p-2 text-right font-normal">Stok {c.label}</th>)}<th className="p-2 font-normal print:table-cell">✓</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const it = r.sku ? byKey.get(r.sku.toLowerCase()) : undefined;
                return (
                  <tr key={r.sku ?? r.nama} className="border-b last:border-b-0">
                    <td className="p-2">{r.nama}{it?.variant ? ` · ${it.variant}` : ""}<span className="block text-12 text-muted-foreground">{r.order} pesanan</span></td>
                    <td className="p-2 text-12">{r.sku ?? <span className="text-destructive">tanpa SKU</span>}</td>
                    <td className="p-2 text-right text-18 font-semibold tabular-nums">{r.qty}</td>
                    {cab.map((c) => {
                      const s = it?.stocks.filter((x) => x.branchId === c.id).reduce((n, x) => n + x.stock, 0) ?? 0;
                      return <td key={c.id} className={`p-2 text-right tabular-nums ${s >= r.qty ? "" : "text-muted-foreground"}`}>{s}</td>;
                    })}
                    <td className="p-2"><span className="inline-block size-4 rounded border" /></td>
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={4 + cab.length} className="p-4 text-center text-muted-foreground">Tidak ada pesanan yang perlu diambil.</td></tr>}
            </tbody>
          </table>
        </div>
      ) : (
        <CekPacking orders={list} plat={PLAT} />
      )}
    </div>
  );
}

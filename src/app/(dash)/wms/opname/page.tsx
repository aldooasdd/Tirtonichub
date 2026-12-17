import Link from "next/link";
import { requireWms } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { tokoGudang } from "@/server/pos-catalog";
import { STATUS_OPN } from "@/lib/wms";
import { ImporStokAccurate, MulaiStokHub, OpnameBaru } from "@/components/wms/opname";
import { hubMulai } from "@/server/stok-hub";

const wib = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "short", timeStyle: "short" });

export default async function OpnamePage() {
  const ctx = await requireWms();
  const [toko, mulai, list] = await Promise.all([tokoGudang(), hubMulai(), prisma.opname.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { _count: { select: { items: true } } } })]);
  const nama = new Map(toko.map((t) => [t.id, t.label]));
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-24 font-semibold">Stock Opname</h1>
        <p className="text-14 text-muted-foreground">Hitung fisik barang per cabang pakai RFID / barcode / ketik. Setelah disetujui Boss/Admin, stok Shopee & Tokopedia cabang disesuaikan.</p>
      </div>
      {!mulai && ctx.allRoles.some((r) => r === "BOSS" || r === "ADMIN") && <MulaiStokHub />}
      {ctx.allRoles.some((r) => r === "BOSS" || r === "ADMIN") && <ImporStokAccurate />}
      <OpnameBaru cabang={toko.filter((t) => t.keys.length).map((t) => ({ id: t.id, label: t.label }))} />
      <div className="divide-y rounded-lg border bg-card text-14">
        {!list.length && <p className="p-4 text-center text-muted-foreground">Belum ada opname.</p>}
        {list.map((o) => (
          <Link key={o.id} href={`/wms/opname/${o.id}`} className="flex flex-wrap items-center gap-3 p-3 hover:bg-muted">
            <span className="font-medium">{o.no}</span>
            <span>{nama.get(o.branchId) ?? "?"}</span>
            <span className="text-muted-foreground">{o.cakupan === "SEMUA" ? "Semua barang" : "Sebagian"} · {o._count.items} SKU{o.catatan ? ` · ${o.catatan}` : ""}</span>
            <span className="text-12 text-muted-foreground">{wib(o.createdAt)}</span>
            <span className={`ml-auto rounded px-2 py-0.5 text-12 ${STATUS_OPN[o.status]?.cls}`}>{STATUS_OPN[o.status]?.label ?? o.status}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

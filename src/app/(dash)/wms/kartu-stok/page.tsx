import Link from "next/link";
import { requireWms } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { buildCatalog, tokoGudang } from "@/server/pos-catalog";
import { JENIS, ulangSemuaJalan } from "@/server/stok-gerak";
import { userNames } from "@/server/user-names";
import { ulangSinkron, ulangSinkronSemua } from "@/server/actions/wms";

type SP = { q?: string; b?: string; j?: string; from?: string; to?: string; gagal?: string };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const wib = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "short", timeStyle: "short" });
const PLAT: Record<string, string> = { SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia", WEBSITE: "Tirtonic.com", BLIBLI: "Blibli" };
type Sinkron = { platform: string; before: number | null; after: number | null; error: string | null }[];

/** Kartu stok (WMS): stok per cabang sekarang + riwayat semua mutasi barang. Cari SKU / nama / scan barcode. */
export default async function KartuStokPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireWms();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const toko = await tokoGudang();
  const cabang = new Map(toko.map((t) => [t.id, t.label]));
  const cat = q ? await buildCatalog(null, toko) : null;
  const ql = q.toLowerCase();
  const pas = cat?.items.find((i) => i.key === ql) ?? null;
  const mirip = !pas && cat ? cat.items.filter((i) => `${i.name} ${i.variant ?? ""} ${i.sku}`.toLowerCase().includes(ql)).slice(0, 30) : [];
  const sku = pas?.sku ?? (q && !mirip.length ? q : null);
  // Stok Accurate hanya untuk dilihat — tidak mengubah stok Hub / marketplace.
  const acc = sku ? await prisma.produkAccurate.findFirst({ where: { aktif: true, OR: [{ upc: { equals: sku, mode: "insensitive" } }, { no: { equals: sku, mode: "insensitive" } }] }, select: { stok: true, syncedAt: true } }) : null;

  const from = sp.from && ISO.test(sp.from) ? new Date(`${sp.from}T00:00:00+07:00`) : undefined;
  const to = sp.to && ISO.test(sp.to) ? new Date(`${sp.to}T23:59:59+07:00`) : undefined;
  const gerak = mirip.length
    ? []
    : await prisma.stokGerak.findMany({
        where: {
          ...(sku ? { sku: { equals: sku, mode: "insensitive" } } : {}),
          ...(sp.b ? { branchId: sp.b } : {}),
          ...(sp.j && JENIS[sp.j] ? { jenis: sp.j } : {}),
          ...(sp.gagal ? { gagal: true } : {}),
          ...(from || to ? { at: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
        },
        orderBy: { at: "desc" },
        take: 300,
      });
  const nama = await userNames(gerak.map((g) => g.userId));
  const href = (x: Partial<SP>) => `/wms/kartu-stok?${new URLSearchParams(Object.entries({ ...sp, ...x }).filter(([, v]) => v) as [string, string][])}`;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-24 font-semibold">Kartu Stok</h1>
        <p className="text-14 text-muted-foreground">Semua barang masuk, keluar, pindah cabang, dan opname. Angka stok yang tayang tetap mengikuti gudang Shopee & Tokopedia tiap cabang.</p>
      </div>

      <form className="flex flex-wrap items-end gap-2 text-14">
        <input name="q" defaultValue={q} autoFocus placeholder="Scan barcode / ketik SKU atau nama barang" className="h-10 min-w-64 flex-1 rounded-md border bg-background px-3" />
        <select name="b" defaultValue={sp.b ?? ""} className="h-10 rounded-md border bg-background px-2">
          <option value="">Semua cabang</option>
          {toko.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
        <select name="j" defaultValue={sp.j ?? ""} className="h-10 rounded-md border bg-background px-2">
          <option value="">Semua jenis</option>
          {Object.entries(JENIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input type="date" name="from" defaultValue={sp.from} className="h-10 rounded-md border bg-background px-2" aria-label="Dari tanggal" />
        <input type="date" name="to" defaultValue={sp.to} className="h-10 rounded-md border bg-background px-2" aria-label="Sampai tanggal" />
        <label className="flex h-10 items-center gap-1 text-12"><input type="checkbox" name="gagal" value="1" defaultChecked={!!sp.gagal} /> Gagal sinkron</label>
        <button className="h-10 rounded-md bg-primary px-4 font-medium text-primary-foreground">Cari</button>
      </form>
      {sp.gagal && (
        <form action={ulangSinkronSemua} className="flex items-center gap-3 text-14">
          <button disabled={ulangSemuaJalan()} className="h-10 rounded-md border px-4 font-medium hover:bg-muted disabled:opacity-50">Ulangi semua gagal</button>
          <span className="text-muted-foreground">{ulangSemuaJalan() ? "Sedang berjalan di latar belakang… muat ulang halaman untuk melihat sisanya." : "Tokopedia yang menolak tidak dihitung gagal selama Shopee berhasil."}</span>
        </form>
      )}

      {mirip.length > 0 && (
        <div className="divide-y rounded-lg border bg-card text-14">
          {mirip.map((i) => (
            <Link key={i.key} href={href({ q: i.sku })} className="flex items-center gap-3 p-3 hover:bg-muted">
              <span className="min-w-0 flex-1 truncate">{i.name}{i.variant ? ` · ${i.variant}` : ""}</span>
              <span className="text-12 text-muted-foreground">{i.sku}</span>
            </Link>
          ))}
        </div>
      )}
      {q && !pas && !mirip.length && <p className="text-14 text-muted-foreground">SKU {q} tidak ada di Produk Master. Riwayat geraknya (kalau ada) tetap ditampilkan.</p>}

      {pas && (
        <section className="rounded-lg border bg-card p-4">
          <p className="font-semibold">{pas.name}{pas.variant ? ` · ${pas.variant}` : ""}</p>
          <p className="text-12 text-muted-foreground">SKU {pas.sku}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {pas.stocks.map((s) => (
              <div key={s.label} className="rounded-md border px-3 py-2 text-14"><span className="text-muted-foreground">{s.label}</span> <b className="tabular-nums">{s.stock}</b></div>
            ))}
            {!pas.stocks.length && <span className="text-14 text-muted-foreground">Stok total {pas.stock}</span>}
          </div>
          {acc && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-14">
              <span className="text-12 text-muted-foreground">Stok Accurate ({wib(acc.syncedAt)})</span>
              {Object.entries(acc.stok as Record<string, number>).map(([g, n]) => (
                <div key={g} className="rounded-md border border-dashed px-3 py-2"><span className="text-muted-foreground">{g}</span> <b className="tabular-nums">{n}</b></div>
              ))}
              {!Object.keys(acc.stok as Record<string, number>).length && <span className="text-muted-foreground">0</span>}
            </div>
          )}
        </section>
      )}

      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-14">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="p-3 font-normal">Waktu</th>
              <th className="p-3 font-normal">Barang</th>
              <th className="p-3 font-normal">Cabang</th>
              <th className="p-3 font-normal">Jenis</th>
              <th className="p-3 text-right font-normal">Qty</th>
              <th className="p-3 text-right font-normal">Stok</th>
              <th className="p-3 font-normal">Oleh</th>
              <th className="p-3 font-normal">Sinkron</th>
            </tr>
          </thead>
          <tbody className="[&>tr]:border-b [&>tr:last-child]:border-b-0">
            {gerak.length === 0 && <tr><td colSpan={8} className="p-4 text-center text-muted-foreground">Belum ada gerak stok.</td></tr>}
            {gerak.map((g) => {
              const sk = (g.sinkron as Sinkron | null) ?? [];
              return (
                <tr key={g.id} className="align-top">
                  <td className="p-3 whitespace-nowrap text-12">{wib(g.at)}</td>
                  <td className="p-3"><Link href={href({ q: g.sku })} className="hover:underline">{g.nama ?? g.sku}</Link>{g.nama && <span className="block text-12 text-muted-foreground">{g.sku}</span>}</td>
                  <td className="p-3">{cabang.get(g.branchId) ?? "-"}</td>
                  <td className="p-3">{JENIS[g.jenis] ?? g.jenis}{g.refId && <span className="block text-12 text-muted-foreground">{g.refId}</span>}{g.catatan && <span className="block text-12 text-muted-foreground">{g.catatan}</span>}</td>
                  <td className={`p-3 text-right font-semibold tabular-nums ${g.qty > 0 ? "text-emerald-600" : g.qty < 0 ? "text-destructive" : ""}`}>{g.qty > 0 ? `+${g.qty}` : g.qty}</td>
                  <td className="p-3 text-right tabular-nums text-muted-foreground">{g.sebelum != null ? `${g.sebelum} → ${g.sesudah ?? "?"}` : g.sesudah != null ? `→ ${g.sesudah}` : "-"}</td>
                  <td className="p-3">{g.userId ? nama(g.userId) : "Sistem"}</td>
                  <td className="p-3 text-12">
                    {sk.map((r, i) => <span key={i} className={`block ${r.error ? "text-destructive" : "text-muted-foreground"}`}>{PLAT[r.platform] ?? r.platform}: {r.error ?? "OK"}</span>)}
                    {!sk.length && <span className="text-destructive">Tidak ada listing dengan gudang cabang ini</span>}
                    {g.gagal && g.jenis !== "JUAL_POS" && (
                      <form action={ulangSinkron}>
                        <input type="hidden" name="id" value={g.id} />
                        <button className="mt-1 rounded-md border px-2 py-0.5 text-12 font-medium hover:bg-muted">Ulangi sinkron</button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

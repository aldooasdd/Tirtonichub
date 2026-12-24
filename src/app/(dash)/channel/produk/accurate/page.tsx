import Link from "next/link";
import type { Prisma } from "@/generated/prisma";
import { prisma } from "@/server/db";
import { requireMenu } from "@/server/auth/akses";
import { fmtWIB } from "@/lib/datetime";
import { kataCari } from "@/lib/accurate-nama";
import { skuAcc } from "@/lib/produk-accurate";
import { statusSinkron } from "@/server/produk-accurate";
import { mulaiSinkronAccurate } from "@/server/actions/produk-accurate";

const PER_PAGE = 60;
const GUDANG = ["Gudang Jogja", "Gudang Solo", "Gudang Semarang"];
const rupiah = (n: number) => "Rp " + new Intl.NumberFormat("id-ID").format(n);
type SP = { q?: string; f?: string; page?: string };

/** Produk Accurate: semua barang aktif di Accurate Online (nama, barcode, harga, stok per gudang, foto). */
export default async function ProdukAccuratePage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireMenu("produk-accurate", "view");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const where: Prisma.ProdukAccurateWhereInput = {
    aktif: true,
    AND: kataCari(q).map((w) => ({ OR: [{ name: { contains: w, mode: "insensitive" as const } }, { upc: { contains: w, mode: "insensitive" as const } }, { no: { contains: w, mode: "insensitive" as const } }] })),
    ...(sp.f === "tanpa-barcode" ? { upc: null } : sp.f === "tanpa-foto" ? { fotoAcc: null } : {}),
  };
  const [total, semua, tanpaBarcode, tanpaFoto, status] = await Promise.all([
    prisma.produkAccurate.count({ where }),
    prisma.produkAccurate.count({ where: { aktif: true } }),
    prisma.produkAccurate.count({ where: { aktif: true, upc: null } }),
    prisma.produkAccurate.count({ where: { aktif: true, fotoAcc: null } }),
    statusSinkron(),
  ]);
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Number(sp.page) || 1));
  const rows = await prisma.produkAccurate.findMany({ where, orderBy: { name: "asc" }, skip: (page - 1) * PER_PAGE, take: PER_PAGE });
  const qs = (o: Partial<SP>) => "?" + new URLSearchParams(Object.entries({ q, f: sp.f, ...o }).filter(([, v]) => v) as [string, string][]).toString();
  const filter: [string, string, number][] = [["", "Semua", semua], ["tanpa-barcode", "Belum ada barcode", tanpaBarcode], ["tanpa-foto", "Tanpa foto", tanpaFoto]];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/channel/produk" className="text-14 text-muted-foreground">← Produk Master</Link>
          <h1 className="text-24 font-semibold">Produk Accurate</h1>
          <p className="text-14 text-muted-foreground">
            Barang aktif di Accurate Online, sinkron otomatis tiap 12 jam.{" "}
            {status?.jalan ? "Sedang sinkron…" : status?.error ? `Sinkron terakhir gagal: ${status.error}` : status ? `Terakhir sinkron ${fmtWIB(new Date(status.at))}.` : "Belum pernah sinkron."}
          </p>
        </div>
        <form action={mulaiSinkronAccurate}>
          <button type="submit" disabled={status?.jalan} className="h-9 rounded-md border px-3 text-14 font-medium disabled:opacity-40">Sinkron sekarang</button>
        </form>
      </div>

      <div className="flex flex-wrap gap-2">
        {filter.map(([f, label, n]) => (
          <Link key={f} href={qs({ f, page: undefined })} className={`rounded-md border px-3 py-1.5 text-14 ${(sp.f ?? "") === f ? "border-primary text-primary" : ""}`}>
            {label} <span className="tabular-nums text-muted-foreground">{n}</span>
          </Link>
        ))}
      </div>

      <form className="flex gap-2">
        {sp.f && <input type="hidden" name="f" value={sp.f} />}
        <input name="q" defaultValue={q} placeholder="Cari nama, barcode, atau kode barang" aria-label="Cari barang" autoComplete="off" className="h-9 min-w-[220px] flex-1 rounded-md border bg-background px-3 text-14" />
        <button type="submit" className="h-9 rounded-md bg-primary px-4 text-14 font-medium text-primary-foreground">Cari</button>
      </form>

      {rows.length === 0 ? (
        <p className="rounded-lg border bg-card py-10 text-center text-muted-foreground">{semua ? "Tidak ada barang yang cocok." : "Belum ada data. Tekan Sinkron sekarang."}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-14">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="p-3">Barang</th>
                <th className="p-3">SKU</th>
                <th className="p-3 text-right">Harga</th>
                {GUDANG.map((g) => <th key={g} className="p-3 text-right">{g.replace("Gudang ", "")}</th>)}
                <th className="p-3 text-right">Lain</th>
              </tr>
            </thead>
            <tbody className="[&>tr]:border-b [&>tr:last-child]:border-b-0">
              {rows.map((p) => {
                const stok = p.stok as Record<string, number>;
                const lain = Object.entries(stok).filter(([g]) => !GUDANG.includes(g)).reduce((a, [, n]) => a + n, 0);
                return (
                  <tr key={p.id} className="align-top">
                    <td className="p-3">
                      <span className="flex items-center gap-3">
                        {p.fotoKey ? (
                          <a href={`/api/file?key=${encodeURIComponent(p.fotoKey)}`} target="_blank" rel="noreferrer" className="shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element -- foto salinan Accurate di S3 */}
                            <img src={`/api/file?key=${encodeURIComponent(p.fotoKey)}`} alt="" loading="lazy" className="size-12 rounded-md border object-cover" />
                          </a>
                        ) : (
                          <span className="size-12 shrink-0 rounded-md bg-muted" aria-hidden />
                        )}
                        <span className="line-clamp-2 font-medium">{p.name}</span>
                      </span>
                    </td>
                    <td className="p-3 font-mono text-12">
                      {skuAcc(p)}
                      {!p.upc && <span className="block font-sans text-muted-foreground">belum ada barcode</span>}
                    </td>
                    <td className="p-3 text-right tabular-nums">{p.harga ? rupiah(p.harga) : "–"}</td>
                    {GUDANG.map((g) => <td key={g} className="p-3 text-right tabular-nums">{stok[g] ?? 0}</td>)}
                    <td className="p-3 text-right tabular-nums">{lain}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-between text-14">
          <span className="text-muted-foreground">{total} barang · halaman {page} dari {pages}</span>
          <span className="flex gap-2">
            {page > 1 && <Link href={qs({ page: String(page - 1) })} className="rounded-md border px-3 py-1.5">Sebelumnya</Link>}
            {page < pages && <Link href={qs({ page: String(page + 1) })} className="rounded-md border px-3 py-1.5">Berikutnya</Link>}
          </span>
        </div>
      )}
    </div>
  );
}

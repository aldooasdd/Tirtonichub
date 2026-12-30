import Link from "next/link";
import type { Prisma } from "@/generated/prisma";
import { prisma } from "@/server/db";
import { aksesSaya, requireMenu } from "@/server/auth/akses";
import { cukup } from "@/lib/akses";
import { fmtWIB } from "@/lib/datetime";
import { kataCari } from "@/lib/accurate-nama";
import { skuAcc } from "@/lib/produk-accurate";
import { idDihapus, statusSinkron } from "@/server/produk-accurate";
import { mulaiSinkronAccurate } from "@/server/actions/produk-accurate";
import { EditStokAccurate, IsiBarcode, PilihHapus, TambahBarang, type AwalBarang } from "@/components/channel/produk-accurate";


const GUDANG = ["Gudang Jogja", "Gudang Solo", "Gudang Semarang"];
const rupiah = (n: number) => "Rp " + new Intl.NumberFormat("id-ID").format(n);
type SP = { q?: string; f?: string; dari?: string };

/** Produk Accurate: semua barang aktif di Accurate Online (nama, barcode, harga, stok per gudang, foto). */
export default async function ProdukAccuratePage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireMenu("produk-accurate", "view");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const hapus = await idDihapus();
  const kelola = cukup((await aksesSaya())["produk-accurate"], "manage");
  const dihapus = sp.f === "dihapus";
  const tampil = { aktif: true, id: { notIn: hapus } };
  const where: Prisma.ProdukAccurateWhereInput = {
    aktif: true,
    id: dihapus ? { in: hapus } : { notIn: hapus },
    AND: kataCari(q).map((w) => ({ OR: [{ name: { contains: w, mode: "insensitive" as const } }, { upc: { contains: w, mode: "insensitive" as const } }, { no: { contains: w, mode: "insensitive" as const } }] })),
    ...(sp.f === "tanpa-barcode" ? { upc: null } : sp.f === "tanpa-foto" ? { fotoAcc: null } : {}),
  };
  // ponytail: semua baris sekaligus (permintaan user, ±7 ribu, foto lazy); kembalikan halaman kalau terasa berat.
  const [rows, semua, tanpaBarcode, tanpaFoto, status] = await Promise.all([
    prisma.produkAccurate.findMany({ where, orderBy: { name: "asc" } }),
    prisma.produkAccurate.count({ where: tampil }),
    prisma.produkAccurate.count({ where: { ...tampil, upc: null } }),
    prisma.produkAccurate.count({ where: { ...tampil, fotoAcc: null } }),
    statusSinkron(),
  ]);
  const qs = (o: Partial<SP>) => "?" + new URLSearchParams(Object.entries({ q, f: sp.f, ...o }).filter(([, v]) => v) as [string, string][]).toString();
  const filter: [string, string, number][] = [["", "Semua", semua], ["tanpa-barcode", "Belum ada barcode", tanpaBarcode], ["tanpa-foto", "Tanpa foto", tanpaFoto], ["dihapus", "Dihapus", hapus.length]];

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

      {kelola && <TambahBarang key={sp.dari ?? ""} awal={sp.dari ? await dariProdukMaster(sp.dari) : null} />}

      <div className="flex flex-wrap gap-2">
        {filter.map(([f, label, n]) => (
          <Link key={f} href={qs({ f })} className={`rounded-md border px-3 py-1.5 text-14 ${(sp.f ?? "") === f ? "border-primary text-primary" : ""}`}>
            {label} <span className="tabular-nums text-muted-foreground">{n}</span>
          </Link>
        ))}
      </div>

      <form className="flex gap-2">
        {sp.f && <input type="hidden" name="f" value={sp.f} />}
        <input name="q" defaultValue={q} placeholder="Cari nama, barcode, atau kode barang" aria-label="Cari barang" autoComplete="off" className="h-9 min-w-[220px] flex-1 rounded-md border bg-background px-3 text-14" />
        <button type="submit" className="h-9 rounded-md bg-primary px-4 text-14 font-medium text-primary-foreground">Cari</button>
      </form>

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-14 text-muted-foreground">{rows.length} barang</span>
          <PilihHapus form="pilih-acc" balik={dihapus} />
        </div>
      )}
      <form id="pilih-acc" className="hidden" />

      {rows.length === 0 ? (
        <p className="rounded-lg border bg-card py-10 text-center text-muted-foreground">{semua ? "Tidak ada barang yang cocok." : "Belum ada data. Tekan Sinkron sekarang."}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-14">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="w-10 p-3"><span className="sr-only">Pilih</span></th>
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
                    <td className="p-3"><input type="checkbox" name="id" value={p.id} form="pilih-acc" aria-label={`Pilih ${p.name}`} className="size-4" /></td>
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
                        <span className="min-w-0">
                          <span className="line-clamp-2 font-medium">{p.name}</span>
                          {kelola && <EditStokAccurate id={p.id} stok={stok} />}
                        </span>
                      </span>
                    </td>
                    <td className="p-3 font-mono text-12">
                      {skuAcc(p)}
                      {!p.upc && <span className="block font-sans text-muted-foreground">belum ada barcode</span>}
                      {!p.upc && kelola && <IsiBarcode id={p.id} />}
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

    </div>
  );
}

/** Export dari Produk Master (?dari=PLATFORM:itemId): isi awal form Tambah produk dari listing marketplace. */
async function dariProdukMaster(dari: string): Promise<AwalBarang | null> {
  const [platform, itemId] = dari.split(":");
  if (!platform || !itemId) return null;
  const [vs, d] = await Promise.all([
    prisma.marketplaceItem.findMany({ where: { platform, itemId, deletedAt: null }, orderBy: { modelId: "asc" } }),
    prisma.marketplaceProduct.findUnique({ where: { platform_productId: { platform, productId: itemId } }, select: { title: true, images: true } }),
  ]);
  if (!vs.length) return null;
  const first = vs[0];
  const name = (first.localName ?? d?.title ?? first.name).replace(/\s+/g, " ").trim();
  const images = Array.isArray(d?.images) ? (d.images as unknown[]).map(String) : [];
  // "Warna: Putih, Ukuran: 42" → "Putih 42"
  const label = (v: string | null) => (v ?? "").split(",").map((x) => x.replace(/^[^:]*:\s*/, "").trim()).filter(Boolean).join(" ");
  const barcode = (s: string | null) => (s && /^\d{8,14}$/.test(s) ? s : "");
  return {
    name,
    fotoUrl: images[0] ?? first.image ?? null,
    varian: vs.map((v) => ({ nama: vs.length > 1 || v.variant ? label(v.variant) : "", upc: barcode(v.localSku ?? v.sku), harga: v.price })),
  };
}

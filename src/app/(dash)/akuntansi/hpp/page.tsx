import Link from "next/link";
import { requireAk } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { n } from "@/server/akuntansi";
import { putuskanHpp } from "@/server/actions/akuntansi";
import { Judul, Pesan, Kotak, Tabel, rp, inputCls, tombolCls, tombolUtama } from "@/components/akuntansi/ui";

const TAB = { CEK: "Perlu dicek", OK: "Dipakai", TOLAK: "Ditolak" } as const;
type Tab = keyof typeof TAB;

export default async function HppPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; ok?: string; err?: string }> }) {
  await requireAk("finance");
  const sp = await searchParams;
  const tab: Tab = sp.tab && sp.tab in TAB ? (sp.tab as Tab) : "CEK";
  const q = sp.q?.trim();
  const [hitung, rows] = await Promise.all([
    prisma.akHpp.groupBy({ by: ["status"], _count: true }),
    prisma.akHpp.findMany({
      where: { status: tab, ...(q ? { OR: [{ nama: { contains: q, mode: "insensitive" } }, { namaAcc: { contains: q, mode: "insensitive" } }, { sku: { contains: q.toLowerCase() } }] } : {}) },
      orderBy: [{ skor: "desc" }, { nama: "asc" }],
      take: 300,
    }),
  ]);
  const jml = (s: string) => hitung.find((h) => h.status === s)?._count ?? 0;
  const balik = `/akuntansi/hpp?tab=${tab}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  const formId = "hpp-pilih";
  return (
    <div className="space-y-5">
      <Judul judul="HPP Barang" ket="HPP dari Nilai Persediaan Accurate, dicocokkan ke varian Hub lewat SKU atau nama barang. Dipakai hanya bila barang belum punya modal dari nota Purchasing." />
      <Pesan sp={sp} />
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(TAB) as Tab[]).map((t) => (
          <Link key={t} href={`/akuntansi/hpp?tab=${t}`} className={`${tombolCls} inline-flex items-center ${t === tab ? "bg-accent" : ""}`}>{TAB[t]} <span className="ml-1.5 tabular-nums text-muted-foreground">{jml(t)}</span></Link>
        ))}
        <form method="get" className="ml-auto flex gap-2">
          <input type="hidden" name="tab" value={tab} />
          <input name="q" defaultValue={q} placeholder="Cari nama / SKU" className={`${inputCls} w-56`} />
          <button className={tombolCls}>Cari</button>
        </form>
      </div>
      <Kotak>
        {rows.length === 0 ? <p className="text-14 text-muted-foreground">{jml("OK") + jml("CEK") + jml("TOLAK") ? "Tidak ada." : "Belum ada. Impor file Nilai Persediaan di Impor Accurate."}</p> : (
          <>
            <form id={formId} action={putuskanHpp} className="mb-3 flex flex-wrap gap-2">
              <input type="hidden" name="balik" value={balik} />
              {tab !== "OK" && <button name="status" value="OK" className={tombolUtama}>Pakai yang dicentang</button>}
              {tab !== "TOLAK" && <button name="status" value="TOLAK" className={tombolCls}>Tolak yang dicentang</button>}
            </form>
            <Tabel kolom={["", "Barang di Hub", "Barang di Accurate", "HPP/unit", "Kecocokan"]} angka={[3, 4]}>
              {rows.map((r) => (
                <tr key={r.sku} className="align-top">
                  <td><input type="checkbox" name="sku" value={r.sku} form={formId} defaultChecked={tab === "CEK" && r.skor >= 0.85} aria-label={`Pilih ${r.nama}`} /></td>
                  <td>{r.nama}<div className="text-12 text-muted-foreground">{r.sku}</div></td>
                  <td>{r.namaAcc}<div className="text-12 text-muted-foreground">{r.kodeAcc}</div></td>
                  <td className="n">{rp(n(r.hpp))}</td>
                  <td className="n text-muted-foreground">{Math.round(r.skor * 100)}%</td>
                </tr>
              ))}
            </Tabel>
            {rows.length === 300 && <p className="mt-2 text-13 text-muted-foreground">Menampilkan 300 teratas. Pakai pencarian untuk yang lain.</p>}
          </>
        )}
      </Kotak>
    </div>
  );
}

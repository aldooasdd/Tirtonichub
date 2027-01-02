import Link from "next/link";
import { requireMedia } from "@/server/auth/rbac";
import { websiteArtikelInsight, websiteReady } from "@/server/marketplace/website";
import { detailArtikelGa4, ga4ReadSiap, type DetailGa4 } from "@/server/ga4-read";
import { durasi, persen, saranInsight, slugDariHref, type ArtikelWeb, type Hitung, type InsightWeb, type Ringkas } from "@/lib/media/artikel-insight";

// Media › Insight Artikel: per artikel tirtonic.com — berapa yang membuka, dari mana, kota, lama baca,
// sampai mana dibaca, dan apakah lanjut ke katalog (produk sesuai topik).
// Sumber utama: pelacak tirtonic.com (GET /api/hub?type=artikel-insight). GA4 = riwayat/pembanding bila tersambung.
export const dynamic = "force-dynamic";

const PERIODE = [7, 30, 90];
const num = (n: number) => n.toLocaleString("id-ID");
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const tgl = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });

type SP = { d?: string; a?: string };

export default async function InsightArtikelPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireMedia();
  const sp = await searchParams;
  const hari = PERIODE.includes(Number(sp.d)) ? Number(sp.d) : 30;

  const [web, ga4] = await Promise.all([
    websiteReady()
      ? websiteArtikelInsight(hari).then((v) => ({ v, err: "" })).catch((e) => ({ v: null as InsightWeb | null, err: errMsg(e) }))
      : Promise.resolve({ v: null as InsightWeb | null, err: "Kunci POINTS_API_SECRET belum diisi di server Tirtonichub." }),
    ga4ReadSiap()
      ? detailArtikelGa4(hari).then((v) => ({ v, err: "" })).catch((e) => ({ v: null as Map<string, DetailGa4> | null, err: errMsg(e) }))
      : Promise.resolve({ v: null as Map<string, DetailGa4> | null, err: "belum tersambung" }),
  ]);

  const data = web.v;
  const adaPelacak = !!data && data.total.kunjungan > 0;
  const pilih = data?.artikel.find((a) => a.id === sp.a) ?? null;
  const pilihGa4 = ga4.v && sp.a ? ga4.v.get(pilih ? slugDariHref(pilih.href) : sp.a) ?? null : null;
  const q = (o: Partial<SP>) => `?${new URLSearchParams({ d: String(hari), ...(sp.a ? { a: sp.a } : {}), ...o } as Record<string, string>)}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-24 font-semibold">Insight Artikel</h1>
          <p className="text-13 text-muted-foreground">
            Pembaca artikel tirtonic.com: dari mana datang, kota, lama baca, dan apakah lanjut ke katalog.
          </p>
        </div>
        <div className="flex gap-1.5">
          {PERIODE.map((p) => (
            <Link key={p} href={q({ d: String(p) })} className={`rounded-full border px-3 py-1 text-13 ${p === hari ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary"}`}>
              {p} hari
            </Link>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 text-12">
        <Status ok={adaPelacak} label="Pelacak tirtonic.com" ket={adaPelacak ? `aktif · ${num(data!.total.kunjungan)} kunjungan` : web.err ? "belum aktif" : "belum ada kunjungan"} />
        <Status ok={!!ga4.v} label="GA4" ket={ga4.v ? "tersambung (riwayat & pembanding)" : ga4.err} />
      </div>

      {!data && (
        <p className="rounded-lg border bg-card p-4 text-14 text-muted-foreground">
          Data pelacak belum bisa diambil dari tirtonic.com ({web.err}). Pelacak mulai mencatat setelah pembaruan web (pull request Tirtonic- #29) dipasang dan tabel
          <code className="mx-1">ArticleVisit</code>dibuat (<code>prisma db push</code>).{ga4.v ? " Sementara itu, angka di bawah memakai GA4." : ""}
        </p>
      )}

      {pilih ? (
        <Detail a={pilih} ga4={pilihGa4} kembali={q({ a: "" }).replace(/&?a=(&|$)/, "$1")} />
      ) : adaPelacak ? (
        <Total r={data!.total} />
      ) : null}

      {data ? <TabelWeb artikel={data.artikel} ga4={ga4.v} q={q} aktif={sp.a} /> : ga4.v ? <TabelGa4 m={ga4.v} /> : null}

      <p className="text-12 text-muted-foreground">
        Catatan: pelacak anonim (tanpa nama/nomor/IP). Kota dari lokasi jaringan, bisa meleset ke kota terdekat. &quot;Lama baca&quot; = detik tab terbuka dan ada gerakan.
        &quot;Lanjut katalog&quot; = membuka halaman produk/shop ≤60 menit sesudah membaca. &quot;Sesuai topik&quot; = produk yang ada di artikel, disebut, atau kategorinya sama.
      </p>
    </div>
  );
}

function Status({ ok, label, ket }: { ok: boolean; label: string; ket: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${ok ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${ok ? "bg-emerald-500" : "bg-muted-foreground/50"}`} />
      <b className="font-medium">{label}</b> {ket}
    </span>
  );
}

function Kpi({ n, label, sub }: { n: string; label: string; sub?: string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-24 font-semibold tabular-nums">{n}</p>
      <p className="text-12 text-muted-foreground">{label}</p>
      {sub && <p className="mt-0.5 text-11 text-muted-foreground">{sub}</p>}
    </div>
  );
}

function Kartu({ judul, children, className = "" }: { judul: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border bg-card p-4 ${className}`}>
      <h2 className="mb-3 text-14 font-medium">{judul}</h2>
      {children}
    </section>
  );
}

function Bars({ data, total, max = 8, kosong = "Belum ada data." }: { data: Hitung[]; total: number; max?: number; kosong?: string }) {
  const top = data.slice(0, max);
  const besar = Math.max(1, ...top.map((d) => d.n));
  if (!top.length || !total) return <p className="text-13 text-muted-foreground">{kosong}</p>;
  return (
    <ul className="space-y-1.5">
      {top.map((d) => (
        <li key={d.label} className="text-13">
          <div className="flex justify-between gap-2">
            <span className="truncate">{d.label}</span>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {num(d.n)} · {persen(d.n, total)}
            </span>
          </div>
          <div className="mt-0.5 h-1.5 rounded-full bg-muted">
            <div className="h-1.5 rounded-full bg-primary" style={{ width: `${(d.n / besar) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Saran({ r, estimasi }: { r: Ringkas; estimasi?: number }) {
  return (
    <Kartu judul="Yang perlu diperhatikan">
      <ul className="list-disc space-y-1 pl-5 text-14">
        {saranInsight(r, estimasi).map((s) => <li key={s}>{s}</li>)}
      </ul>
    </Kartu>
  );
}

function Harian({ h }: { h: { tgl: string; n: number }[] }) {
  if (!h.length) return <p className="text-13 text-muted-foreground">Belum ada data.</p>;
  const besar = Math.max(1, ...h.map((x) => x.n));
  return (
    <div className="flex h-28 items-end gap-[3px]">
      {h.map((x) => (
        <div key={x.tgl} title={`${x.tgl}: ${x.n} kunjungan`} className="min-w-[4px] flex-1 rounded-t bg-primary/80" style={{ height: `${Math.max(4, (x.n / besar) * 100)}%` }} />
      ))}
    </div>
  );
}

function Corong({ r }: { r: Ringkas }) {
  const n = r.kunjungan;
  const baca30 = r.baca.bucket.filter((b) => ["30 dtk–1 mnt", "1–3 mnt", "> 3 mnt"].includes(b.label)).reduce((t, b) => t + b.n, 0);
  const langkah = [
    { l: "Membuka artikel", v: n },
    { l: "Membaca ≥ 30 detik", v: baca30 },
    { l: "Sampai 75% artikel", v: r.scroll.find((s) => s.label === "≥ 75%")?.n ?? 0 },
    { l: "Klik produk di artikel", v: r.klikProduk },
    { l: "Lanjut membuka katalog", v: r.bukaKatalog },
    { l: "Membuka produk sesuai topik", v: r.bukaTopik },
  ];
  return (
    <ul className="space-y-1.5">
      {langkah.map((s) => (
        <li key={s.l} className="text-13">
          <div className="flex justify-between gap-2">
            <span>{s.l}</span>
            <span className="tabular-nums text-muted-foreground">{num(s.v)} · {persen(s.v, n)}</span>
          </div>
          <div className="mt-0.5 h-2 rounded-full bg-muted">
            <div className="h-2 rounded-full bg-emerald-500" style={{ width: `${n ? (s.v / n) * 100 : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Ringkasan({ r, estimasi }: { r: Ringkas; estimasi?: number }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi n={num(r.kunjungan)} label="kunjungan (klik buka)" />
        <Kpi n={num(r.pengunjung)} label="pengunjung unik" />
        <Kpi n={r.baca.terukur ? durasi(r.baca.median) : "–"} label="lama baca (median)" sub={estimasi ? `perkiraan ${durasi(estimasi)}` : undefined} />
        <Kpi n={persen(r.scroll.find((s) => s.label === "≥ 75%")?.n ?? 0, r.kunjungan)} label="sampai 75% artikel" />
        <Kpi n={persen(r.bukaKatalog, r.kunjungan)} label="lanjut ke katalog" sub={`${num(r.bukaKatalog)} kunjungan`} />
        <Kpi n={persen(r.bukaTopik, r.kunjungan)} label="buka produk sesuai topik" sub={`${num(r.bukaTopik)} kunjungan`} />
      </div>
      <Saran r={r} estimasi={estimasi} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Kartu judul="Dari mana mereka datang"><Bars data={r.sumber} total={r.kunjungan} /></Kartu>
        <Kartu judul="Kota pembaca"><Bars data={r.kota} total={r.kunjungan} max={10} /></Kartu>
        <Kartu judul="Provinsi & perangkat">
          <Bars data={r.provinsi} total={r.kunjungan} max={5} />
          <div className="mt-4"><Bars data={r.perangkat} total={r.kunjungan} /></div>
        </Kartu>
        <Kartu judul="Berapa lama membaca"><Bars data={r.baca.bucket} total={r.kunjungan} /></Kartu>
        <Kartu judul="Dari membaca ke katalog"><Corong r={r} /></Kartu>
        <Kartu judul="Kunjungan per hari"><Harian h={r.harian} /></Kartu>
      </div>
    </>
  );
}

function Total({ r }: { r: Ringkas }) {
  return (
    <div className="space-y-4">
      <h2 className="text-16 font-semibold">Semua artikel</h2>
      <Ringkasan r={r} />
    </div>
  );
}

function Detail({ a, ga4, kembali }: { a: ArtikelWeb; ga4: DetailGa4 | null; kembali: string }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link href={kembali} className="text-13 text-muted-foreground hover:text-primary">← Semua artikel</Link>
          <h2 className="mt-1 text-18 font-semibold leading-snug">
            <a href={a.href} target="_blank" rel="noreferrer" className="hover:text-primary hover:underline">{a.judul}</a>
          </h2>
          <p className="text-12 text-muted-foreground">Terbit {tgl(a.tanggal)}{a.tag ? ` · ${a.tag}` : ""} · dibaca {num(a.views)}× sejak terbit</p>
        </div>
      </div>
      <Ringkasan r={a} estimasi={a.estimasiDetik} />
      <Kartu judul="Produk yang dibuka sesudah membaca">
        {a.produk.length ? (
          <ul className="divide-y text-14">
            {a.produk.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-1.5">
                <a href={p.href} target="_blank" rel="noreferrer" className="min-w-0 truncate hover:text-primary hover:underline">{p.nama}</a>
                <span className="flex shrink-0 items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-11 ${p.topik ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground"}`}>
                    {p.topik ? "sesuai topik" : "di luar topik"}
                  </span>
                  <span className="tabular-nums text-muted-foreground">{num(p.n)}×</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-13 text-muted-foreground">Belum ada pembaca yang membuka produk sesudah membaca artikel ini.</p>
        )}
      </Kartu>
      {ga4 && (
        <Kartu judul="Pembanding GA4 (periode yang sama)">
          <div className="grid gap-4 sm:grid-cols-4">
            <div><p className="text-20 font-semibold tabular-nums">{num(ga4.views)}</p><p className="text-12 text-muted-foreground">tampilan halaman</p></div>
            <div><p className="text-20 font-semibold tabular-nums">{num(ga4.users)}</p><p className="text-12 text-muted-foreground">pengguna</p></div>
            <div><p className="text-20 font-semibold tabular-nums">{durasi(ga4.bacaRata)}</p><p className="text-12 text-muted-foreground">rata-rata engagement</p></div>
            <div><p className="text-14">{ga4.sumber[0]?.label ?? "–"}</p><p className="text-12 text-muted-foreground">asal terbesar</p></div>
          </div>
        </Kartu>
      )}
    </div>
  );
}

function TabelWeb({ artikel, ga4, q, aktif }: { artikel: ArtikelWeb[]; ga4: Map<string, DetailGa4> | null; q: (o: Partial<SP>) => string; aktif?: string }) {
  return (
    <Kartu judul="Per artikel">
      <div className="overflow-x-auto">
        <table className="w-full text-13">
          <thead>
            <tr className="border-b text-left text-12 text-muted-foreground">
              <th className="py-2 pr-3 font-medium">Artikel</th>
              <th className="px-2 py-2 text-right font-medium">Kunjungan</th>
              <th className="px-2 py-2 text-right font-medium">Pengunjung</th>
              <th className="px-2 py-2 font-medium">Asal utama</th>
              <th className="px-2 py-2 font-medium">Kota utama</th>
              <th className="px-2 py-2 text-right font-medium">Lama baca</th>
              <th className="px-2 py-2 text-right font-medium">Sampai 75%</th>
              <th className="px-2 py-2 text-right font-medium">Lanjut katalog</th>
              <th className="px-2 py-2 text-right font-medium">Sesuai topik</th>
              {ga4 && <th className="px-2 py-2 text-right font-medium">GA4 views</th>}
            </tr>
          </thead>
          <tbody>
            {artikel.map((a) => {
              const kota = a.kota.find((k) => k.label !== "Tidak diketahui");
              const g = ga4?.get(slugDariHref(a.href));
              return (
                <tr key={a.id} className={`border-b last:border-0 ${aktif === a.id ? "bg-primary/5" : ""}`}>
                  <td className="max-w-[320px] py-1.5 pr-3">
                    <Link href={q({ a: a.id })} className="line-clamp-2 hover:text-primary hover:underline">{a.judul}</Link>
                    <span className="text-11 text-muted-foreground">{tgl(a.tanggal)}</span>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{num(a.kunjungan)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{num(a.pengunjung)}</td>
                  <td className="px-2 py-1.5">{a.sumber[0]?.label ?? "–"}</td>
                  <td className="px-2 py-1.5">{kota?.label ?? "–"}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{a.baca.terukur ? durasi(a.baca.median) : "–"}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{persen(a.scroll.find((s) => s.label === "≥ 75%")?.n ?? 0, a.kunjungan)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{persen(a.bukaKatalog, a.kunjungan)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{persen(a.bukaTopik, a.kunjungan)}</td>
                  {ga4 && <td className="px-2 py-1.5 text-right tabular-nums">{g ? num(g.views) : "–"}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Kartu>
  );
}

function TabelGa4({ m }: { m: Map<string, DetailGa4> }) {
  const rows = [...m.values()].sort((a, b) => b.views - a.views);
  return (
    <Kartu judul="Per artikel (GA4)">
      <div className="overflow-x-auto">
        <table className="w-full text-13">
          <thead>
            <tr className="border-b text-left text-12 text-muted-foreground">
              <th className="py-2 pr-3 font-medium">Artikel</th>
              <th className="px-2 py-2 text-right font-medium">Views</th>
              <th className="px-2 py-2 text-right font-medium">Pengguna</th>
              <th className="px-2 py-2 text-right font-medium">Rata engagement</th>
              <th className="px-2 py-2 font-medium">Asal utama</th>
              <th className="px-2 py-2 font-medium">Kota utama</th>
              <th className="px-2 py-2 font-medium">Perangkat</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.slug} className="border-b last:border-0">
                <td className="max-w-[320px] py-1.5 pr-3">
                  <a href={`https://www.tirtonic.com/articles/${r.slug}`} target="_blank" rel="noreferrer" className="line-clamp-2 hover:text-primary hover:underline">{r.slug}</a>
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums">{num(r.views)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{num(r.users)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{durasi(r.bacaRata)}</td>
                <td className="px-2 py-1.5">{r.sumber[0]?.label ?? "–"}</td>
                <td className="px-2 py-1.5">{r.kota.find((k) => k.label !== "Tidak diketahui")?.label ?? "–"}</td>
                <td className="px-2 py-1.5">{r.perangkat[0]?.label ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Kartu>
  );
}

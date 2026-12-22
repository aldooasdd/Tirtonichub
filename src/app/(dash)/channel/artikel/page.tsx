import Link from "next/link";
import { requireMenu } from "@/server/auth/akses";
import { laporanArtikel, ga4ReadSiap, type BarisArtikel } from "@/server/ga4-read";

/** Penjualan per artikel tirtonic.com: dari GA4 (atribusi sesi yang mendarat di /articles/* lalu beli). */
export const dynamic = "force-dynamic";

const rp = (n: number) => "Rp " + Math.round(n).toLocaleString("id-ID");
const pct = (n: number) => (n * 100).toFixed(1) + "%";

export default async function ArtikelPenjualanPage({ searchParams }: { searchParams: Promise<{ hari?: string }> }) {
  await requireMenu("artikel", "view");
  const hari = Math.min(365, Math.max(1, Number((await searchParams).hari) || 28));

  if (!ga4ReadSiap())
    return (
      <Shell hari={hari}>
        <p className="rounded-lg border bg-card p-4 text-14 text-muted-foreground">
          GA4 baca belum dikonfigurasi. Isi di server: <code>GA4_PROPERTY_ID</code>, <code>GA4_SA_EMAIL</code>,{" "}
          <code>GA4_SA_KEY</code> (private key service account, akses Viewer di properti GA4).
        </p>
      </Shell>
    );

  let rows: BarisArtikel[] = [];
  let err = "";
  try {
    rows = await laporanArtikel(hari);
  } catch (e) {
    err = e instanceof Error ? e.message : String(e);
  }

  const totalOmzet = rows.reduce((n, r) => n + r.omzet, 0);
  const totalBeli = rows.reduce((n, r) => n + r.pembelian, 0);
  const sepi = rows.filter((r) => r.views >= 30 && r.pembelian === 0).length;

  return (
    <Shell hari={hari}>
      {err ? (
        <p className="rounded-lg border bg-card p-4 text-14 text-destructive">Gagal ambil data GA4: {err}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Omzet dari artikel" value={rp(totalOmzet)} />
            <Stat label="Pembelian" value={totalBeli.toLocaleString("id-ID")} />
            <Stat label="Artikel cuan" value={String(rows.filter((r) => r.pembelian > 0).length)} />
            <Stat label="Ramai tapi nol beli" value={String(sepi)} sub="views ≥ 30" />
          </div>

          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-14">
              <thead>
                <tr className="border-b text-left text-12 text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Artikel</th>
                  <th className="px-3 py-2 text-right font-medium">Dibaca</th>
                  <th className="px-3 py-2 text-right font-medium">Sesi (landing)</th>
                  <th className="px-3 py-2 text-right font-medium">Pembelian</th>
                  <th className="px-3 py-2 text-right font-medium">Omzet</th>
                  <th className="px-3 py-2 text-right font-medium">Konversi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.slug} className="border-b last:border-0">
                    <td className="px-3 py-1.5">
                      <a href={`https://www.tirtonic.com${r.path}`} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                        {r.slug}
                      </a>
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{r.views.toLocaleString("id-ID")}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{r.sesi.toLocaleString("id-ID")}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{r.pembelian.toLocaleString("id-ID")}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{rp(r.omzet)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{r.sesi ? pct(r.conv) : "–"}</td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                      Belum ada data artikel pada rentang ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-12 text-muted-foreground">
            Atribusi = sesi GA4 yang <b>mendarat</b> di halaman artikel lalu <code>purchase</code> di sesi sama. Beli beda-hari / beda-perangkat bisa tak terhitung.
          </p>
        </>
      )}
    </Shell>
  );
}

function Shell({ hari, children }: { hari: number; children: React.ReactNode }) {
  const opsi = [7, 28, 90];
  return (
    <div className="space-y-4">
      <div>
        <Link href="/channel" className="text-14 text-muted-foreground">← Tirtonic Channel</Link>
        <h1 className="text-24 font-semibold">Penjualan Artikel</h1>
        <p className="text-14 text-muted-foreground">Artikel tirtonic.com yang benar-benar menghasilkan penjualan (data GA4).</p>
      </div>
      <div className="flex gap-2 text-14">
        {opsi.map((h) => (
          <Link key={h} href={`?hari=${h}`} className={`rounded-full border px-3 py-1 ${hari === h ? "border-primary bg-primary text-primary-foreground" : ""}`}>
            {h} hari
          </Link>
        ))}
      </div>
      {children}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-12 text-muted-foreground">{label}{sub ? ` · ${sub}` : ""}</p>
      <p className="text-20 font-semibold tabular-nums">{value}</p>
    </div>
  );
}

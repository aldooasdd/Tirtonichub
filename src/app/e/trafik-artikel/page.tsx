import { requireMedia } from "@/server/auth/rbac";
import { laporanArtikel, ga4ReadSiap, type BarisArtikel } from "@/server/ga4-read";

// Tertanam di Tirtonic Studio → CPR/Performance → "Trafik Artikel". Data dari GA4 (butuh env GA4 baca).
export const dynamic = "force-dynamic";

const rp = (n: number) => "Rp" + new Intl.NumberFormat("id-ID").format(Math.round(n));
const num = (n: number) => n.toLocaleString("id-ID");
const pct = (n: number) => (n * 100).toFixed(1) + "%";

export default async function TrafikArtikelPage({ searchParams }: { searchParams: Promise<{ hari?: string }> }) {
  await requireMedia();
  const hari = Math.min(365, Math.max(1, Number((await searchParams).hari) || 28));

  if (!ga4ReadSiap())
    return (
      <Wrap hari={hari}>
        <div className="rounded-xl border bg-white p-4 text-13 text-[#73777F]">
          Belum tersambung ke GA4. Admin isi di server: <code>GA4_PROPERTY_ID</code>, <code>GA4_SA_EMAIL</code>,{" "}
          <code>GA4_SA_KEY</code> (service account akses Viewer di properti GA4). Setelah tersambung, trafik &amp; penjualan tiap artikel muncul di sini.
        </div>
      </Wrap>
    );

  let rows: BarisArtikel[] = [];
  let err = "";
  try {
    rows = await laporanArtikel(hari);
  } catch (e) {
    err = e instanceof Error ? e.message : String(e);
  }
  const tViews = rows.reduce((n, r) => n + r.views, 0);
  const tBeli = rows.reduce((n, r) => n + r.pembelian, 0);
  const tOmzet = rows.reduce((n, r) => n + r.omzet, 0);

  return (
    <Wrap hari={hari}>
      {err ? (
        <div className="rounded-xl border bg-white p-4 text-13 text-red-600">Gagal ambil data GA4: {err}</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Kpi label="Total dibaca" value={num(tViews)} />
            <Kpi label="Pembelian" value={num(tBeli)} />
            <Kpi label="Omzet" value={rp(tOmzet)} />
          </div>
          <section className="rounded-xl border bg-white p-4">
            <div className="overflow-x-auto">
              <table className="w-full text-12">
                <thead className="text-left text-[#73777F]">
                  <tr>
                    <th className="py-1 pr-2 font-medium">Artikel</th>
                    <th className="px-2 text-right font-medium">Dibaca</th>
                    <th className="px-2 text-right font-medium">Sesi</th>
                    <th className="px-2 text-right font-medium">Beli</th>
                    <th className="px-2 text-right font-medium">Omzet</th>
                    <th className="pl-2 text-right font-medium">Konv.</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.slug} className="border-t">
                      <td className="max-w-[280px] truncate py-1.5 pr-2" title={r.slug}>
                        <a href={`https://www.tirtonic.com${r.path}`} target="_blank" rel="noreferrer" className="text-[#2563eb] hover:underline">
                          {r.slug}
                        </a>
                      </td>
                      <td className="px-2 text-right tabular-nums">{num(r.views)}</td>
                      <td className="px-2 text-right tabular-nums">{num(r.sesi)}</td>
                      <td className="px-2 text-right tabular-nums">{num(r.pembelian)}</td>
                      <td className="px-2 text-right tabular-nums">{rp(r.omzet)}</td>
                      <td className="pl-2 text-right font-semibold tabular-nums">{r.sesi ? pct(r.conv) : "–"}</td>
                    </tr>
                  ))}
                  {!rows.length && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-[#73777F]">
                        Belum ada data artikel pada rentang ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-11 text-[#73777F]">
              Atribusi = sesi GA4 yang mendarat di halaman artikel lalu membeli di sesi sama. Beli beda-hari / beda-perangkat bisa tak terhitung.
            </p>
          </section>
        </>
      )}
    </Wrap>
  );
}

function Wrap({ hari, children }: { hari: number; children: React.ReactNode }) {
  const opsi = [7, 28, 90];
  return (
    <div className="space-y-3 p-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-16 font-semibold">Trafik Artikel</h1>
          <p className="text-12 text-[#73777F]">Artikel tirtonic.com yang menghasilkan penjualan (data GA4).</p>
        </div>
        <div className="flex gap-1.5 text-12">
          {opsi.map((h) => (
            <a key={h} href={`?hari=${h}`} className={`rounded-full border px-3 py-1 ${hari === h ? "border-[#2563eb] bg-[#2563eb] text-white" : "bg-white"}`}>
              {h} hari
            </a>
          ))}
        </div>
      </div>
      {children}
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-white p-3">
      <p className="text-11 text-[#73777F]">{label}</p>
      <p className="text-18 font-semibold tabular-nums">{value}</p>
    </div>
  );
}

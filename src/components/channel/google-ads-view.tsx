import { googleAds, googleAdsSiap } from "@/server/google-ads";

const num = (n: number) => new Intl.NumberFormat("id-ID").format(Math.round(n));
const uang = (n: number, c: string) => (c === "IDR" ? "Rp " + num(n) : `${num(n)} ${c}`);
const roas = (nilai: number, biaya: number) => (biaya && nilai ? (nilai / biaya).toFixed(2) : "-");
const sambung = <a href="/api/google-ads/login" className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-14 font-medium text-primary-foreground">Sambungkan Google</a>;

/** Tab Iklan → Google: biaya & hasil Google Ads per kampanye. */
export async function GoogleAdsView({ from, to, ok, err }: { from: string; to: string; ok?: boolean; err?: string }) {
  const belum = googleAdsSiap();
  if (belum) return <p className="rounded-lg border bg-card p-4 text-14 text-destructive">Google Ads belum disiapkan: {belum}</p>;
  let d: Awaited<ReturnType<typeof googleAds>>;
  try {
    d = await googleAds(from, to);
  } catch (e) {
    const m = e instanceof Error ? e.message : "gagal";
    return (
      <div className="space-y-3 rounded-lg border bg-card p-4 text-14">
        {err && <p className="text-destructive">Gagal menyambungkan: {err}</p>}
        {m === "BELUM_SAMBUNG" ? <p>Sambungkan akun Google yang punya akses ke akun iklan Tirtonic.</p> : <p className="text-destructive">Google Ads belum bisa ditarik: {m}</p>}
        {sambung}
      </div>
    );
  }
  const t = d.total;
  const kartu: [string, string][] = [
    ["Biaya", uang(t.biaya, d.mataUang)],
    ["Impresi", num(t.impresi)],
    ["Klik", num(t.klik)],
    ["CTR", t.impresi ? `${((t.klik / t.impresi) * 100).toFixed(2)}%` : "-"],
    ["CPC", t.klik ? uang(t.biaya / t.klik, d.mataUang) : "-"],
    ["Konversi", t.konversi.toLocaleString("id-ID", { maximumFractionDigits: 1 })],
    ["Nilai konversi", uang(t.nilai, d.mataUang)],
    ["ROAS", roas(t.nilai, t.biaya)],
  ];
  return (
    <div className="space-y-4">
      {ok && <p className="rounded-md bg-emerald-500/10 px-3 py-2 text-14 text-emerald-700">Google Ads tersambung.</p>}
      <form className="flex flex-wrap items-end gap-2 text-14">
        <input type="hidden" name="p" value="GOOGLE" />
        <label className="flex flex-col gap-1 text-12 text-muted-foreground">Dari<input type="date" name="from" defaultValue={from} className="h-9 rounded-md border bg-background px-2 text-14 text-foreground" /></label>
        <label className="flex flex-col gap-1 text-12 text-muted-foreground">Sampai<input type="date" name="to" defaultValue={to} className="h-9 rounded-md border bg-background px-2 text-14 text-foreground" /></label>
        <button className="h-9 rounded-md bg-primary px-4 font-medium text-primary-foreground">Terapkan</button>
        <span className="text-12 text-muted-foreground">Akun: {d.akun} · <a href="/api/google-ads/login" className="underline">sambungkan ulang</a></span>
      </form>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {kartu.map(([l, v]) => (
          <div key={l} className="rounded-lg border bg-card p-3"><p className="text-12 text-muted-foreground">{l}</p><p className="text-20 font-semibold tabular-nums">{v}</p></div>
        ))}
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-14">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="p-3 font-normal">Kampanye</th>
              <th className="p-3 text-right font-normal">Biaya</th>
              <th className="p-3 text-right font-normal">Impresi</th>
              <th className="p-3 text-right font-normal">Klik</th>
              <th className="p-3 text-right font-normal">Konversi</th>
              <th className="p-3 text-right font-normal">Nilai</th>
              <th className="p-3 text-right font-normal">ROAS</th>
            </tr>
          </thead>
          <tbody className="[&>tr]:border-b [&>tr:last-child]:border-b-0">
            {d.kampanye.length === 0 && <tr><td colSpan={7} className="p-4 text-center text-muted-foreground">Tidak ada kampanye tayang di rentang ini.</td></tr>}
            {d.kampanye.map((k, i) => (
              <tr key={i}>
                <td className="p-3">{k.nama}{k.status && k.status !== "ENABLED" && <span className="ml-2 text-12 text-muted-foreground">{k.status === "PAUSED" ? "dijeda" : k.status.toLowerCase()}</span>}</td>
                <td className="p-3 text-right tabular-nums">{uang(k.biaya, d.mataUang)}</td>
                <td className="p-3 text-right tabular-nums">{num(k.impresi)}</td>
                <td className="p-3 text-right tabular-nums">{num(k.klik)}</td>
                <td className="p-3 text-right tabular-nums">{k.konversi.toLocaleString("id-ID", { maximumFractionDigits: 1 })}</td>
                <td className="p-3 text-right tabular-nums">{uang(k.nilai, d.mataUang)}</td>
                <td className="p-3 text-right tabular-nums">{roas(k.nilai, k.biaya)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

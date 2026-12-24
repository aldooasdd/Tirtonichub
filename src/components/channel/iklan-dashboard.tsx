import Link from "next/link";
import { ExternalLink, RefreshCw } from "lucide-react";
import { prisma } from "@/server/db";
import { userNames } from "@/server/user-names";
import { ambilIklan, marginIklan, periode, type DataKanal, type Hari } from "@/server/iklan";
import { aksiSaran, perbaruiIklan, simpanMargin } from "@/server/actions/iklan";
import { KANAL, SINYAL, URUT, alokasi, laba, saranIklan, sinyal, type Kanal, type Sinyal } from "@/lib/iklan";

type SP = { per?: string; t?: string; k?: string };
const TABS = [
  { key: "act", label: "Tindakan" },
  { key: "kw", label: "Kata kunci & produk" },
  { key: "ov", label: "Tren & alokasi" },
  { key: "aturan", label: "Aturan" },
  { key: "log", label: "Riwayat" },
];
const WARNA: Record<Sinyal, string> = {
  up: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  hold: "bg-sky-500/15 text-sky-700 dark:text-sky-400",
  watch: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  loss: "bg-red-500/15 text-red-700 dark:text-red-400",
};
const BAR: Record<Sinyal, string> = { up: "bg-emerald-500", hold: "bg-sky-500", watch: "bg-amber-500", loss: "bg-red-500" };

const nowDate = () => new Date();
const jt = (n: number) => {
  const a = Math.abs(n);
  if (a < 500) return "Rp0";
  const s = a >= 1e6 ? `${(a / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt` : `${Math.round(a / 1e3).toLocaleString("id-ID")} rb`;
  return `${n < 0 ? "−" : ""}Rp${s}`;
};
const x = (n: number) => `${n.toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}×`;
const jumlah = (h: Hari[]) => h.reduce((t, d) => ({ biaya: t.biaya + d.biaya, omzet: t.omzet + d.omzet, order: t.order + d.order }), { biaya: 0, omzet: 0, order: 0 });
const wib = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function Chip({ s }: { s: Sinyal | null }) {
  if (!s) return <span className="text-12 text-muted-foreground">-</span>;
  return <span className={`inline-block rounded-full px-2 py-0.5 text-12 font-semibold whitespace-nowrap ${WARNA[s]}`}>{SINYAL[s]}</span>;
}

/** Garis ROAS harian + garis putus-putus impas. */
function Spark({ hari, impas, warna }: { hari: Hari[]; impas: number; warna: string }) {
  const v = hari.map((d) => (d.biaya ? d.omzet / d.biaya : 0));
  if (v.length < 2) return <div className="h-9" />;
  const mx = Math.max(...v, impas) * 1.1 || 1;
  const pts = v.map((r, i) => `${((i / (v.length - 1)) * 200).toFixed(1)},${(36 - (r / mx) * 36).toFixed(1)}`).join(" ");
  const by = 36 - (impas / mx) * 36;
  return (
    <svg viewBox="0 0 200 36" preserveAspectRatio="none" className="h-9 w-full" aria-hidden>
      <line x1="0" x2="200" y1={by} y2={by} className="stroke-muted-foreground" strokeDasharray="3 3" />
      <polyline points={pts} fill="none" stroke={warna} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Dashboard Iklan gabungan (baca + saran). Data platform di-cache 10 menit. */
export async function IklanDashboard({ sp, owner, kelola = true }: { sp: SP; owner: boolean; kelola?: boolean }) {
  const n = sp.per === "1" ? 1 : sp.per === "7" ? 7 : 30;
  const tab = TABS.some((t) => t.key === sp.t) ? sp.t! : "act";
  const filt = URUT.includes(sp.k as Kanal) ? (sp.k as Kanal) : null;
  const q = (o: Partial<SP>) => {
    const p = new URLSearchParams();
    const v = { per: String(n), t: tab, k: filt ?? undefined, ...o };
    for (const [k, val] of Object.entries(v)) if (val) p.set(k, val);
    return `/channel/iklan?${p}`;
  };

  const [data, m, sembunyi] = await Promise.all([ambilIklan(n), marginIklan(), prisma.iklanSaran.findMany({ where: { until: { gt: nowDate() } }, select: { key: true } })]);
  const K = data.kanal;
  const ok = URUT.filter((k) => K[k].ok);
  const tot = Object.fromEntries(URUT.map((k) => [k, jumlah(K[k].hari)])) as Record<Kanal, ReturnType<typeof jumlah>>;
  const biaya = ok.reduce((s, k) => s + tot[k].biaya, 0);
  const omzet = ok.reduce((s, k) => s + tot[k].omzet, 0);
  const untung = ok.reduce((s, k) => s + laba(tot[k].omzet, tot[k].biaya, m[k]), 0);
  const lalu = ok.reduce((s, k) => ({ biaya: s.biaya + (K[k].lalu?.biaya ?? 0), omzet: s.omzet + (K[k].lalu?.omzet ?? 0) }), { biaya: 0, omzet: 0 });
  const roas = biaya ? omzet / biaya : 0;
  const roasLalu = lalu.biaya ? lalu.omzet / lalu.biaya : 0;
  const aktif = ok.filter((k) => tot[k].biaya > 0);
  const best = [...aktif].sort((a, b) => laba(tot[b].omzet, tot[b].biaya, m[b]) - laba(tot[a].omzet, tot[a].biaya, m[a]))[0];
  const rugi = aktif.filter((k) => sinyal(tot[k].omzet, tot[k].biaya, m[k]) === "loss");
  const hidden = new Set(sembunyi.map((s) => s.key));
  const saran = saranIklan(
    ok.flatMap((k) => K[k].kampanye),
    data.istilah,
    m,
  ).filter((s) => !hidden.has(s.key));

  const delta = (now: number, prev: number) => {
    if (!prev) return <span className="text-12 text-muted-foreground">belum ada pembanding</span>;
    const d = ((now - prev) / prev) * 100;
    return <span className={`text-12 ${d >= 0 ? "text-emerald-600" : "text-red-600"}`}>{d >= 0 ? "▲" : "▼"} {Math.abs(Math.round(d))}% vs {n} hari sebelumnya</span>;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-24 font-semibold">Iklan</h1>
          <p className="text-14 text-muted-foreground">Semua iklan dalam satu layar: untung atau rugi setelah biaya iklan, dan apa yang perlu dikerjakan.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-14">
          <div className="inline-flex rounded-md border p-0.5">
            {[1, 7, 30].map((d) => (
              <Link key={d} href={q({ per: String(d) })} className={`rounded px-3 py-1 font-medium ${n === d ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
                {d === 1 ? "Hari ini" : `${d} hari`}
              </Link>
            ))}
          </div>
          {kelola && (
            <form action={perbaruiIklan}>
              <button className="inline-flex h-8 items-center gap-1 rounded-md border px-3"><RefreshCw className="size-4" /> Perbarui</button>
            </form>
          )}
          <Link href="/channel/iklan?p=SHOPEE" className="h-8 rounded-md border px-3 leading-8">Detail Shopee</Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 text-12" aria-label="Status data">
        {URUT.map((k) => (
          <span key={k} title={K[k].error} className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 ${K[k].ok ? "" : "text-muted-foreground"}`}>
            <i className={`size-2 shrink-0 rounded-full ${K[k].ok ? "bg-emerald-500" : k === "tokped" ? "bg-muted-foreground" : "bg-amber-500"}`} />
            <span className="truncate">{KANAL[k].nama} · {K[k].ok ? "baca saja" : K[k].error}</span>
          </span>
        ))}
      </div>

      <section className="grid gap-4 rounded-lg border bg-card p-4 lg:grid-cols-[1fr_auto]">
        <div className="space-y-2">
          <p className="text-12 font-medium tracking-wide text-muted-foreground uppercase">Kesimpulan {n} hari terakhir</p>
          {ok.length === 0 ? (
            <p className="text-16">Belum ada platform iklan yang tersambung.</p>
          ) : (
            <p className="text-16 leading-relaxed">
              Iklan <b className={untung >= 0 ? "text-emerald-600" : "text-red-600"}>{untung >= 0 ? "untung" : "rugi"} {jt(Math.abs(untung))}</b> setelah biaya iklan.
              {best && ` ${KANAL[best].nama} paling menguntungkan`}
              {rugi.length ? `; ${rugi.map((k) => KANAL[k].nama).join(" dan ")} masih rugi.` : best ? "." : ""}
              {saran.length > 0 && ` Ada ${saran.length} tindakan menunggu di bawah.`}
            </p>
          )}
          <p className="text-12 text-muted-foreground">
            Laba setelah iklan = omzet dari iklan × margin kanal − biaya iklan. Margin: {URUT.map((k) => `${KANAL[k].nama} ${Math.round(m[k] * 100)}%`).join(", ")} (atur di tab Aturan).
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:w-[560px]">
          {[
            ["Biaya iklan", jt(biaya), delta(biaya, lalu.biaya)],
            ["Omzet dari iklan", jt(omzet), delta(omzet, lalu.omzet)],
            ["ROAS gabungan", biaya ? x(roas) : "-", delta(roas, roasLalu)],
            ["Laba setelah iklan", jt(untung), <span key="l" className={`text-12 ${untung >= 0 ? "text-emerald-600" : "text-red-600"}`}>{untung >= 0 ? "positif" : "negatif"}</span>],
          ].map(([l, v, e], i) => (
            <div key={i} className="rounded-md border p-3">
              <p className="text-12 text-muted-foreground">{l}</p>
              <p className="text-20 font-semibold tabular-nums">{v}</p>
              {e}
            </div>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-12 text-muted-foreground">
        <span><Chip s="up" /> untung jelas</span>
        <span><Chip s="hold" /> untung tipis</span>
        <span><Chip s="watch" /> dekat impas</span>
        <span><Chip s="loss" /> di bawah impas</span>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label="Per platform">
        {URUT.map((k) => {
          const d = K[k];
          const t = tot[k];
          const impas = 1 / m[k];
          const r = t.biaya ? t.omzet / t.biaya : 0;
          const s = sinyal(t.omzet, t.biaya, m[k]);
          const pf = laba(t.omzet, t.biaya, m[k]);
          const w = data.web;
          const webInfo = k === "google" && (
            <p className="border-t pt-2 text-12 text-muted-foreground">
              Tirtonic.com: <b className="text-foreground">{w.order}</b> order lunas · {jt(w.omzet)}
              {d.ok && t.biaya > 0 && <> · ROAS web <b className="text-foreground">{x(w.omzet / t.biaya)}</b></>}
              <br />
              {w.siap ? `Terkirim ke GA4/Ads: ${w.ga4}/${w.order}` : "GA4_API_SECRET belum diisi di server: konversi belum dikirim."}
            </p>
          );
          const head = (
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 font-semibold"><i className="size-2.5 shrink-0 rounded-full" style={{ background: KANAL[k].warna }} /><span className="truncate" title={KANAL[k].nama}>{KANAL[k].nama}</span></span>
              {d.ok && s && <span className="shrink-0"><Chip s={s} /></span>}
            </div>
          );
          if (!d.ok)
            return (
              <div key={k} className="space-y-3 rounded-lg border bg-card p-4 text-14 opacity-80">
                {head}
                <p className="text-muted-foreground">{d.error}</p>
                {d.sambungGoogle && <a href="/api/google-ads/login" className="inline-flex h-9 items-center rounded-md bg-primary px-4 font-medium text-primary-foreground">Sambungkan Google</a>}
                {d.sambungTiktok && <a href="/api/tiktok-ads/login" className="inline-flex h-9 items-center rounded-md bg-primary px-4 font-medium text-primary-foreground">Sambungkan TikTok</a>}
                {webInfo}
              </div>
            );
          if (!t.biaya && !t.omzet)
            return (
              <div key={k} className="space-y-3 rounded-lg border bg-card p-4 text-14">
                {head}
                <p className="text-muted-foreground">Tersambung. Belum ada iklan berjalan di {n} hari ini.</p>
                {webInfo}
              </div>
            );
          return (
            <Link key={k} href={q({ t: "ov", k: filt === k ? undefined : k })} aria-pressed={filt === k} className={`block space-y-3 rounded-lg border bg-card p-4 text-14 hover:border-primary ${filt === k ? "border-primary ring-1 ring-primary" : ""}`}>
              {head}
              <div className="flex items-baseline gap-2">
                <b className="text-24 tabular-nums">{t.biaya ? x(r) : "-"}</b>
                <span className="text-12 text-muted-foreground">ROAS · impas {x(impas)}</span>
              </div>
              <div className="relative h-2 rounded-full bg-muted">
                <div className={`h-2 rounded-full ${s ? BAR[s] : ""}`} style={{ width: `${Math.min((r / 8) * 100, 100)}%` }} />
                <div className="absolute -top-1 h-4 w-0.5 bg-foreground" style={{ left: `${Math.min((impas / 8) * 100, 100)}%` }} title="impas" />
              </div>
              <Spark hari={d.hari} impas={impas} warna={KANAL[k].warna} />
              <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 gap-y-1 text-12">
                <span /><span className="text-right text-muted-foreground">{n} hari</span><span className="text-right text-muted-foreground">per hari</span>
                <span className="text-muted-foreground">Biaya</span><b className="text-right tabular-nums">{jt(t.biaya)}</b><span className="text-right tabular-nums">{jt(t.biaya / n)}</span>
                <span className="text-muted-foreground">Omzet</span><b className="text-right tabular-nums">{jt(t.omzet)}</b><span className="text-right tabular-nums">{jt(t.omzet / n)}</span>
                <span className="text-muted-foreground">Order</span><b className="text-right tabular-nums">{Math.round(t.order)}</b><span className="text-right tabular-nums">{(t.order / n).toLocaleString("id-ID", { maximumFractionDigits: 1 })}</span>
                <span className="text-muted-foreground">Laba</span><b className={`text-right tabular-nums ${pf >= 0 ? "text-emerald-600" : "text-red-600"}`}>{jt(pf)}</b><span className={`text-right tabular-nums ${pf >= 0 ? "text-emerald-600" : "text-red-600"}`}>{jt(pf / n)}</span>
              </div>
              {webInfo}
            </Link>
          );
        })}
      </section>

      <BiayaHarian K={K} ok={ok} n={n} />

      <nav className="flex gap-1 overflow-x-auto border-b" role="tablist">
        {TABS.map((t) => (
          <Link key={t.key} href={q({ t: t.key })} role="tab" aria-selected={tab === t.key} className={`-mb-px border-b-2 px-3 py-2 text-14 whitespace-nowrap ${tab === t.key ? "border-primary font-medium" : "border-transparent text-muted-foreground"}`}>
            {t.label}
            {t.key === "act" && saran.length > 0 && <span className="ml-1.5 rounded-full bg-primary px-1.5 text-12 text-primary-foreground">{saran.length}</span>}
          </Link>
        ))}
      </nav>

      {tab === "act" && (
        <div className="space-y-3">
          <p className="text-12 text-muted-foreground">Saran dibuat otomatis dari data. Hub belum bisa mengubah iklan langsung: buka platformnya, ubah di sana, lalu tandai selesai.</p>
          {saran.length === 0 && <p className="rounded-lg border bg-card p-6 text-center text-14 text-muted-foreground">Tidak ada tindakan. Saran baru muncul saat data berubah.</p>}
          {saran.map((s) => (
            <article key={s.key} className="flex flex-wrap gap-4 rounded-lg border bg-card p-4 text-14">
              <i className={`w-1 shrink-0 self-stretch rounded-full ${BAR[s.sinyal]}`} />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Chip s={s.sinyal} />
                  <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-12"><i className="size-2 rounded-full" style={{ background: KANAL[s.kanal].warna }} />{KANAL[s.kanal].nama}</span>
                  <span className="rounded-full border px-2 py-0.5 text-12">↗ Ubah di {KANAL[s.kanal].tempat}</span>
                  {s.perluOwner && <span className="rounded-full border border-amber-500/50 px-2 py-0.5 text-12 text-amber-700 dark:text-amber-400">Perlu Owner</span>}
                </div>
                <h3 className="font-semibold">{s.judul}</h3>
                <p className="text-muted-foreground">{s.alasan}</p>
                <p className="inline-block rounded bg-muted px-2 py-0.5 font-mono text-12">{s.ubah}</p>
                <p className="text-12 text-muted-foreground">Dampak: <b className="text-foreground">{s.dampak}</b></p>
              </div>
              {kelola && (
              <form action={aksiSaran} className="flex flex-wrap content-start gap-2 sm:w-48 sm:flex-col">
                <input type="hidden" name="key" value={s.key} />
                <input type="hidden" name="judul" value={s.judul} />
                <a href={s.key.startsWith("neg:") ? "https://ads.google.com/aw/searchterms" : K[s.kanal].link} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center justify-center gap-1 rounded-md bg-primary px-3 font-medium text-primary-foreground">
                  Buka {KANAL[s.kanal].tempat.split(" ")[0]} <ExternalLink className="size-3.5" />
                </a>
                <button name="aksi" value="selesai" className="h-9 rounded-md border px-3">Tandai selesai</button>
                <button name="aksi" value="tunda" className="h-9 rounded-md border px-3">Tunda 3 hari</button>
                <button name="aksi" value="abaikan" className="h-9 rounded-md border px-3 text-muted-foreground">Abaikan</button>
              </form>
              )}
            </article>
          ))}
        </div>
      )}

      {tab === "kw" && (
        <div className="space-y-5">
          <section className="space-y-2">
            <h2 className="text-16 font-semibold">Istilah penelusuran Google <span className="text-12 font-normal text-muted-foreground">yang diketik orang sampai iklan muncul, {n} hari</span></h2>
            {data.istilahError && <p className="rounded-md bg-amber-500/10 p-3 text-12 text-amber-700 dark:text-amber-400">Belum bisa ditarik: {data.istilahError}</p>}
            {!K.google.ok && !data.istilahError && <p className="rounded-md border bg-card p-3 text-14 text-muted-foreground">Google Ads belum tersambung.</p>}
            {K.google.ok && (
              <div className="overflow-x-auto rounded-lg border bg-card">
                <table className="w-full text-14">
                  <thead><tr className="border-b text-left text-12 text-muted-foreground"><th className="p-3 font-normal">Yang diketik orang</th><th className="p-3 font-normal">Kampanye</th><th className="p-3 text-right font-normal">Biaya</th><th className="p-3 text-right font-normal">Klik</th><th className="p-3 text-right font-normal">Order</th><th className="p-3 font-normal">Sinyal</th><th className="p-3 font-normal">Tindakan</th></tr></thead>
                  <tbody className="[&>tr]:border-b [&>tr:last-child]:border-0">
                    {data.istilah.length === 0 && <tr><td colSpan={7} className="p-4 text-center text-muted-foreground">Belum ada data istilah.</td></tr>}
                    {data.istilah.map((t, i) => {
                      const s: Sinyal = t.konversi > 0 ? "up" : t.biaya >= 100_000 ? "loss" : "watch";
                      return (
                        <tr key={i}>
                          <td className="p-3 font-medium">{t.teks}</td>
                          <td className="p-3 text-muted-foreground">{t.kampanye}</td>
                          <td className="p-3 text-right tabular-nums">{jt(t.biaya)}</td>
                          <td className="p-3 text-right tabular-nums">{t.klik}</td>
                          <td className="p-3 text-right tabular-nums">{t.konversi.toLocaleString("id-ID", { maximumFractionDigits: 1 })}</td>
                          <td className="p-3">{t.konversi > 0 ? <span className={`rounded-full px-2 py-0.5 text-12 font-semibold ${WARNA.up}`}>Bagus</span> : <Chip s={s} />}</td>
                          <td className="p-3 text-12">{t.konversi > 0 ? "Pertahankan" : <a href="https://ads.google.com/aw/searchterms" target="_blank" rel="noreferrer" className="text-primary underline">Jadikan negatif di Google Ads</a>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section className="space-y-2">
            <h2 className="text-16 font-semibold">ROAS per produk Shopee <span className="text-12 font-normal text-muted-foreground">iklan produk, {n} hari</span></h2>
            {!K.shopee.ok ? (
              <p className="rounded-md border bg-card p-3 text-14 text-muted-foreground">{K.shopee.error}</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border bg-card">
                <table className="w-full text-14">
                  <thead><tr className="border-b text-left text-12 text-muted-foreground"><th className="p-3 font-normal">Produk</th><th className="p-3 text-right font-normal">Biaya iklan</th><th className="p-3 text-right font-normal">Omzet</th><th className="p-3 text-right font-normal">ROAS</th><th className="p-3 font-normal">Sinyal</th><th className="p-3 font-normal">Saran</th></tr></thead>
                  <tbody className="[&>tr]:border-b [&>tr:last-child]:border-0">
                    {(K.shopee.produk ?? []).length === 0 && <tr><td colSpan={6} className="p-4 text-center text-muted-foreground">Tidak ada iklan produk yang jalan.</td></tr>}
                    {[...(K.shopee.produk ?? [])].sort((a, b) => b.biaya - a.biaya).map((p, i) => {
                      const s = sinyal(p.omzet, p.biaya, m.shopee);
                      return (
                        <tr key={i}>
                          <td className="p-3 font-medium">{p.nama}</td>
                          <td className="p-3 text-right tabular-nums">{jt(p.biaya)}</td>
                          <td className="p-3 text-right tabular-nums">{jt(p.omzet)}</td>
                          <td className="p-3 text-right font-semibold tabular-nums">{p.biaya ? x(p.omzet / p.biaya) : "-"}</td>
                          <td className="p-3"><Chip s={s} /></td>
                          <td className="p-3 text-12 text-muted-foreground">{s === "up" ? "Naikkan anggaran produk ini" : s === "hold" ? "Pertahankan" : s === "watch" ? "Uji foto, judul, atau harga" : "Kurangi iklan produk ini"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === "ov" && <TrenAlokasi K={K} ok={ok} n={n} m={m} filt={filt} hapusFilter={q({ k: undefined })} />}

      {tab === "aturan" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <form action={simpanMargin} className="space-y-3 rounded-lg border bg-card p-4 text-14">
            <h2 className="text-16 font-semibold">Margin per kanal</h2>
            <p className="text-12 text-muted-foreground">Laba kotor per Rp1 omzet setelah HPP & potongan kanal. Impas ROAS = 1 ÷ margin. {owner ? "" : "Hanya Owner yang bisa mengubah."}</p>
            {URUT.map((k) => (
              <label key={k} className="flex items-center justify-between gap-3">
                <span>{KANAL[k].nama}</span>
                <span className="flex items-center gap-2">
                  <input name={k} type="number" min={1} max={90} step={0.5} defaultValue={Math.round(m[k] * 1000) / 10} disabled={!owner} className="h-9 w-20 rounded-md border bg-background px-2 text-right tabular-nums disabled:opacity-60" />
                  <span className="w-28 text-12 text-muted-foreground">% · impas {x(1 / m[k])}</span>
                </span>
              </label>
            ))}
            {owner && <button className="h-9 rounded-md bg-primary px-4 font-medium text-primary-foreground">Simpan margin</button>}
          </form>
          <div className="space-y-2 rounded-lg border bg-card p-4 text-14">
            <h2 className="text-16 font-semibold">Aturan otomatis</h2>
            <p className="text-muted-foreground">Menyusul setelah izin ubah iklan aktif (Google Akses Dasar, Meta ads_management). Contoh: jeda kata kunci boros, batas kenaikan anggaran 30%/hari, persetujuan Owner untuk perubahan besar, jeda iklan saat stok habis.</p>
          </div>
        </div>
      )}

      {tab === "log" && <Riwayat />}
    </div>
  );
}

/** Biaya iklan per hari, ditumpuk per platform (semua tanggal periode, hari tanpa data = 0). */
function BiayaHarian({ K, ok, n }: { K: Record<Kanal, DataKanal>; ok: Kanal[]; n: number }) {
  const { from } = periode(n);
  const tgl = Array.from({ length: n }, (_, i) => new Date(new Date(from + "T00:00:00Z").getTime() + i * 86_400_000).toISOString().slice(0, 10));
  const per = new Map(tgl.map((d) => [d, {} as Partial<Record<Kanal, number>>]));
  for (const k of ok) for (const d of K[k].hari) {
    const v = per.get(d.date);
    if (v) v[k] = (v[k] ?? 0) + d.biaya;
  }
  const kanal = ok.filter((k) => tgl.some((d) => per.get(d)![k]));
  const sum = (d: string) => kanal.reduce((s, k) => s + (per.get(d)![k] ?? 0), 0);
  const total = tgl.reduce((s, d) => s + sum(d), 0);
  const W = 760, H = 220, L = 50, B = 28, T = 16;
  const mx = Math.max(1, ...tgl.map(sum)) * 1.1;
  const cw = (W - L - 10) / n;
  const y = (v: number) => T + (H - T - B) * (1 - v / mx);
  const bw = Math.max(cw * 0.6, 4);
  const lbl = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

  return (
    <section className="space-y-2 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-16 font-semibold">Biaya iklan per hari</h2>
        <span className="text-12 text-muted-foreground">Total {jt(total)} · rata-rata {jt(total / n)}/hari</span>
      </div>
      {kanal.length === 0 ? (
        <p className="py-8 text-center text-14 text-muted-foreground">Belum ada biaya iklan di {n} hari ini.</p>
      ) : (
        <div className="overflow-x-auto">
          <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[480px] text-12" role="img" aria-label="Grafik biaya iklan per hari per platform">
            {[0, 0.5, 1].map((f) => (
              <g key={f}>
                <line x1={L} x2={W - 10} y1={y(mx * f)} y2={y(mx * f)} className="stroke-border" />
                <text x={L - 6} y={y(mx * f) + 4} textAnchor="end" className="fill-muted-foreground">{jt(mx * f)}</text>
              </g>
            ))}
            {tgl.map((d, i) => {
              const cx = L + cw * i + cw / 2;
              let atas = 0;
              const tip = `${lbl(d)}: ${jt(sum(d))}\n` + kanal.map((k) => `${KANAL[k].nama} ${jt(per.get(d)![k] ?? 0)}`).join("\n");
              return (
                <g key={d}>
                  <title>{tip}</title>
                  {kanal.map((k) => {
                    const v = per.get(d)![k] ?? 0;
                    if (!v) return null;
                    const r = <rect key={k} x={cx - bw / 2} y={y(atas + v)} width={bw} height={y(atas) - y(atas + v)} style={{ fill: KANAL[k].warna }} />;
                    atas += v;
                    return r;
                  })}
                  <rect x={cx - cw / 2} y={T} width={cw} height={H - T - B} fill="transparent" />
                  {(n === 7 || i % 3 === 0 || i === n - 1) && <text x={cx} y={H - 8} textAnchor="middle" className="fill-muted-foreground">{lbl(d)}</text>}
                </g>
              );
            })}
          </svg>
        </div>
      )}
      <div className="flex flex-wrap gap-4 text-12 text-muted-foreground">
        {kanal.map((k) => (
          <span key={k} className="flex items-center gap-1">
            <i className="size-2.5 rounded-sm" style={{ background: KANAL[k].warna }} />
            {KANAL[k].nama} {jt(tgl.reduce((s, d) => s + (per.get(d)![k] ?? 0), 0))}
          </span>
        ))}
        {URUT.filter((k) => !K[k].ok).map((k) => <span key={k} title={K[k].error}>{KANAL[k].nama}: data belum masuk</span>)}
      </div>
    </section>
  );
}

/** Grafik biaya vs omzet (per minggu untuk 30 hari, per hari untuk 7 hari), pembagian anggaran, tabel kampanye. */
function TrenAlokasi({ K, ok, n, m, filt, hapusFilter }: { K: Record<Kanal, DataKanal>; ok: Kanal[]; n: number; m: Record<Kanal, number>; filt: Kanal | null; hapusFilter: string }) {
  const perTgl = new Map<string, { biaya: number; omzet: number }>();
  for (const k of ok) for (const d of K[k].hari) {
    const v = perTgl.get(d.date) ?? { biaya: 0, omzet: 0 };
    perTgl.set(d.date, { biaya: v.biaya + d.biaya, omzet: v.omzet + d.omzet });
  }
  const hari = [...perTgl.entries()].sort(([a], [b]) => a.localeCompare(b));
  const grup = n <= 7 ? hari.map(([d, v]) => ({ label: d.slice(8) + "/" + d.slice(5, 7), ...v })) : [];
  if (n > 7)
    for (let i = 0; i < hari.length; i += 7) {
      const c = hari.slice(i, i + 7);
      grup.push({ label: `${c[0][0].slice(8)}/${c[0][0].slice(5, 7)}`, biaya: c.reduce((s, [, v]) => s + v.biaya, 0), omzet: c.reduce((s, [, v]) => s + v.omzet, 0) });
    }
  const W = 760, H = 220, L = 50, B = 28, T = 16;
  const mx = Math.max(1, ...grup.map((g) => Math.max(g.biaya, g.omzet))) * 1.1;
  const cw = (W - L - 10) / Math.max(grup.length, 1);
  const y = (v: number) => T + (H - T - B) * (1 - v / mx);
  const pts = grup.map((g, i) => `${L + cw * i + cw / 2},${y(g.omzet)}`).join(" ");

  const biaya = Object.fromEntries(ok.map((k) => [k, K[k].hari.reduce((s, d) => s + d.biaya, 0)]));
  const omzet = Object.fromEntries(ok.map((k) => [k, K[k].hari.reduce((s, d) => s + d.omzet, 0)]));
  const rec = alokasi(biaya, omzet, m);
  const total = Object.values(biaya).reduce((s, v) => s + v, 0);
  const stack = (o: Partial<Record<Kanal, number>>) => (
    <div className="flex h-7 overflow-hidden rounded-md bg-muted text-12 font-semibold text-white">
      {URUT.filter((k) => (o[k] ?? 0) > 0).map((k) => {
        const p = ((o[k] ?? 0) / total) * 100;
        return <span key={k} className="flex items-center justify-center" style={{ width: `${p}%`, background: KANAL[k].warna }}>{p > 9 ? `${Math.round(p)}%` : ""}</span>;
      })}
    </div>
  );
  const kamp = ok.flatMap((k) => K[k].kampanye).filter((c) => !filt || c.kanal === filt).sort((a, b) => b.biaya - a.biaya);

  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="space-y-2 rounded-lg border bg-card p-4">
          <h2 className="text-16 font-semibold">Biaya iklan vs omzet dari iklan, per {n === 7 ? "hari" : "minggu"}</h2>
          {grup.length === 0 ? (
            <p className="py-8 text-center text-14 text-muted-foreground">Belum ada data.</p>
          ) : (
            <div className="overflow-x-auto">
              <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[480px] text-12" role="img" aria-label="Grafik biaya iklan dan omzet">
                {[0, 0.5, 1].map((f) => (
                  <g key={f}>
                    <line x1={L} x2={W - 10} y1={y(mx * f)} y2={y(mx * f)} className="stroke-border" />
                    <text x={L - 6} y={y(mx * f) + 4} textAnchor="end" className="fill-muted-foreground">{jt(mx * f)}</text>
                  </g>
                ))}
                {grup.map((g, i) => {
                  const cx = L + cw * i + cw / 2;
                  const bw = cw * 0.4;
                  return (
                    <g key={i}>
                      <rect x={cx - bw / 2} y={y(g.biaya)} width={bw} height={H - B - y(g.biaya)} rx={3} className="fill-muted-foreground/30" />
                      <text x={cx} y={H - 8} textAnchor="middle" className="fill-muted-foreground">{g.label}</text>
                    </g>
                  );
                })}
                <polyline points={pts} fill="none" className="stroke-primary" strokeWidth={2.5} />
                {grup.map((g, i) => <circle key={i} cx={L + cw * i + cw / 2} cy={y(g.omzet)} r={3.5} className="fill-primary" />)}
              </svg>
            </div>
          )}
          <div className="flex gap-4 text-12 text-muted-foreground">
            <span className="flex items-center gap-1"><i className="size-2.5 rounded-sm bg-muted-foreground/30" />Biaya iklan</span>
            <span className="flex items-center gap-1"><i className="size-2.5 rounded-sm bg-primary" />Omzet dari iklan</span>
          </div>
        </section>
        <section className="space-y-3 rounded-lg border bg-card p-4 text-14">
          <h2 className="text-16 font-semibold">Pembagian anggaran</h2>
          {total <= 0 ? (
            <p className="text-muted-foreground">Belum ada biaya iklan.</p>
          ) : (
            <>
              <div className="space-y-1"><div className="flex justify-between text-12 text-muted-foreground"><span>Sekarang</span><span>{jt(total)}</span></div>{stack(biaya)}</div>
              <div className="space-y-1"><div className="flex justify-between text-12 text-muted-foreground"><span>Disarankan (total sama)</span><span>{jt(total)}</span></div>{stack(rec)}</div>
              <div className="flex flex-wrap gap-3 text-12 text-muted-foreground">
                {URUT.map((k) => <span key={k} className="flex items-center gap-1"><i className="size-2.5 rounded-sm" style={{ background: KANAL[k].warna }} />{KANAL[k].nama}</span>)}
              </div>
              <p className="text-12 text-muted-foreground">40% anggaran kanal Rugi dan 15% kanal Awasi dipindah ke kanal dengan laba per rupiah tertinggi.</p>
            </>
          )}
        </section>
      </div>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-16 font-semibold">Kampanye <span className="text-12 font-normal text-muted-foreground">· {filt ? KANAL[filt].nama : "semua platform"}</span></h2>
          {filt && <Link href={hapusFilter} className="rounded-md border px-3 py-1 text-14">Tampilkan semua platform</Link>}
        </div>
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-14">
            <thead><tr className="border-b text-left text-12 text-muted-foreground"><th className="p-3 font-normal">Kampanye</th><th className="p-3 font-normal">Platform</th><th className="p-3 text-right font-normal">Biaya</th><th className="p-3 text-right font-normal">Omzet</th><th className="p-3 text-right font-normal">ROAS</th><th className="p-3 text-right font-normal">Impas</th><th className="p-3 text-right font-normal">Laba</th><th className="p-3 font-normal">Sinyal</th><th className="p-3" /></tr></thead>
            <tbody className="[&>tr]:border-b [&>tr:last-child]:border-0">
              {kamp.length === 0 && <tr><td colSpan={9} className="p-4 text-center text-muted-foreground">Belum ada kampanye.</td></tr>}
              {kamp.map((c, i) => {
                const pf = laba(c.omzet, c.biaya, m[c.kanal]);
                const dijeda = !!c.status && c.status !== "ENABLED";
                return (
                  <tr key={i} className={dijeda ? "opacity-60" : ""}>
                    <td className="p-3 font-medium">{c.nama}{dijeda && <span className="ml-1 text-12 font-normal text-muted-foreground">(dijeda)</span>}</td>
                    <td className="p-3 whitespace-nowrap"><i className="mr-1.5 inline-block size-2 rounded-full" style={{ background: KANAL[c.kanal].warna }} />{KANAL[c.kanal].nama}</td>
                    <td className="p-3 text-right tabular-nums">{jt(c.biaya)}</td>
                    <td className="p-3 text-right tabular-nums">{jt(c.omzet)}</td>
                    <td className="p-3 text-right font-semibold tabular-nums">{c.biaya ? x(c.omzet / c.biaya) : "-"}</td>
                    <td className="p-3 text-right tabular-nums">{x(1 / m[c.kanal])}</td>
                    <td className={`p-3 text-right tabular-nums ${pf >= 0 ? "text-emerald-600" : "text-red-600"}`}>{jt(pf)}</td>
                    <td className="p-3"><Chip s={sinyal(c.omzet, c.biaya, m[c.kanal])} /></td>
                    <td className="p-3"><a href={K[c.kanal].link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-12 text-primary underline">Buka <ExternalLink className="size-3" /></a></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/** Riwayat: semua aksi di halaman Iklan (ActivityLog action "iklan_*"). */
async function Riwayat() {
  const log = await prisma.activityLog.findMany({ where: { action: { startsWith: "iklan_" } }, orderBy: { createdAt: "desc" }, take: 50 });
  const names = await userNames(log.map((l) => l.actorId));
  const AKSI: Record<string, string> = { iklan_saran_selesai: "Menandai selesai", iklan_saran_tunda: "Menunda 3 hari", iklan_saran_abaikan: "Mengabaikan saran", iklan_margin: "Mengubah margin kanal" };
  return (
    <section className="divide-y rounded-lg border bg-card text-14">
      {log.length === 0 && <p className="p-6 text-center text-muted-foreground">Belum ada perubahan.</p>}
      {log.map((l) => {
        const after = (l.after ?? {}) as { judul?: string } & Record<string, number>;
        return (
          <div key={l.id} className="flex flex-wrap gap-x-4 gap-y-1 p-3">
            <time className="w-28 shrink-0 text-12 text-muted-foreground tabular-nums">{wib(l.createdAt)}</time>
            <div className="min-w-0 flex-1">
              <b>{AKSI[l.action] ?? l.action}{after.judul ? `: ${after.judul}` : ""}</b>
              <p className="text-12 text-muted-foreground">
                {names(l.actorId)}
                {l.action === "iklan_margin" && ` · ${URUT.map((k) => `${KANAL[k].nama} ${Math.round((after[k] ?? 0) * 100)}%`).join(", ")}`}
              </p>
            </div>
          </div>
        );
      })}
    </section>
  );
}

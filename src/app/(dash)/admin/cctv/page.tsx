import Link from "next/link";
import { requireReports } from "@/server/auth/rbac";
import { JAM, TOKO, simulasi, type Toko } from "@/lib/cctv-simulasi";
import { prisma } from "@/server/db";
import { kameraDepan, kunciFoto, perJam, type StatusCctv } from "@/lib/cctv";
import { MuatUlang } from "@/components/admin/muat-ulang";
import { tandaiKejadian } from "@/server/actions/cctv";

const WARNA = { tunggu: "bg-amber-500/15 text-amber-700 dark:text-amber-400", kasir: "bg-red-500/15 text-red-700 dark:text-red-400", ramai: "bg-sky-500/15 text-sky-700 dark:text-sky-400" };
const awalHariWIB = () => new Date(new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10) + "T00:00:00+07:00");
const umur = (iso: string) => Date.now() - Date.parse(iso);
const foto = (k: string, at: string) => `/api/file?key=${encodeURIComponent(kunciFoto(k))}&t=${encodeURIComponent(at)}`;

/** Data asli Jogja dari robot `cctv` (portal Bardi + deteksi orang). */
async function DataJogja() {
  const s = await prisma.akSetting.findUnique({ where: { key: "cctv:status" } });
  const st = s ? (JSON.parse(s.value) as StatusCctv) : null;
  const rows = await prisma.cctvMenit.findMany({ where: { at: { gte: awalHariWIB() } }, orderBy: { at: "asc" } });
  const jam = perJam(rows);
  const kamera = [...new Set(rows.map((r) => r.kamera))];
  const mati = st ? umur(st.at) > 5 * 60_000 : true;
  const mx = Math.max(1, ...jam.map((j) => Math.max(j.dalam, j.depan)));
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <MuatUlang detik={st && !st.login ? 10 : 60} />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-16 font-semibold">Data asli Jogja (uji coba)</h2>
        <span className="text-12 text-muted-foreground">
          {!st ? "Robot CCTV belum pernah lapor." : mati ? `Robot tidak lapor sejak ${new Date(st.at).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta" })}.` : st.login ? `Robot jalan · ${st.kamera.length} kamera` : "Menunggu login Bardi"}
          {st?.pesan ? ` · ${st.pesan}` : ""}
        </span>
      </div>
      {st && !st.login && !mati && (
        <div className="space-y-2">
          <p className="text-14">Robot belum login ke portal Bardi. Kalau layar di bawah menampilkan QR, scan pakai app Bardi (Me → ikon scan). Layar diperbarui tiap 10 detik.</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- layar robot dari S3 */}
          <img src={foto("login", st.at)} alt="Layar login portal Bardi di robot" className="max-w-full rounded-md border" />
        </div>
      )}
      {kamera.length > 0 && (
        <>
          <div className="space-y-1.5">
            <p className="text-12 text-muted-foreground">Rata-rata orang terlihat per jam hari ini (dalam toko = jumlah kamera dalam; depan = kamera depan)</p>
            {jam.map((j) => (
              <div key={j.jam} className="grid grid-cols-[3rem_1fr_3rem] items-center gap-2 text-12">
                <span className="tabular-nums text-muted-foreground">{j.jam}.00</span>
                <span className="space-y-0.5">
                  <span className="block h-2 rounded-full bg-primary" style={{ width: `${(j.dalam / mx) * 100}%` }} title={`Dalam toko ${j.dalam.toFixed(1)}`} />
                  <span className="block h-2 rounded-full bg-muted-foreground/40" style={{ width: `${(j.depan / mx) * 100}%` }} title={`Depan ${j.depan.toFixed(1)}`} />
                </span>
                <span className="text-right tabular-nums">{j.dalam.toLocaleString("id-ID", { maximumFractionDigits: 1 })}</span>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {kamera.map((k) => {
              const r = rows.filter((x) => x.kamera === k);
              const akhir = r[r.length - 1];
              return (
                <figure key={k} className="space-y-1">
                  {/* eslint-disable-next-line @next/next/no-img-element -- gambar kamera terakhir dari S3 */}
                  <img src={foto(k, st?.at ?? "")} alt={`Kamera ${k}`} loading="lazy" className="aspect-video w-full rounded-md border object-cover" />
                  <figcaption className="text-12">
                    <b>{k}</b>{kameraDepan(k) ? " (depan)" : ""}
                    <span className="block text-muted-foreground">Sekarang {akhir?.maks ?? 0} orang · maks hari ini {Math.max(0, ...r.map((x) => x.maks))}</span>
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

const fileUrl = (k: string) => `/api/file?key=${encodeURIComponent(k)}`;
const jamWIB = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Rekap pegang HP ≥ 5 menit per cabang (7 hari terakhir), cek manual Benar/Bukan. */
async function RekapHp({ toko }: { toko: Toko }) {
  const list = await prisma.cctvKejadian.findMany({ where: { cabang: toko }, orderBy: { mulai: "desc" }, take: 100 });
  const belum = list.filter((k) => !k.status).length;
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-16 font-semibold">Pegang HP 5 menit atau lebih · {toko}</h2>
        <span className="text-12 text-muted-foreground">{list.length} kejadian · {belum} belum dicek · belum dibedakan staf/pelanggan</span>
      </div>
      {list.length === 0 ? (
        <p className="py-6 text-center text-14 text-muted-foreground">Belum ada kejadian.</p>
      ) : (
        <ul className="divide-y">
          {list.map((k) => (
            <li key={k.id} className="space-y-2 py-3 text-14">
              <div className="flex flex-wrap items-center gap-2">
                <b className="tabular-nums">{jamWIB(k.mulai)}</b>
                <span className="text-muted-foreground">{k.kamera}</span>
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-12 font-semibold text-amber-700 dark:text-amber-400">{Math.round(k.detik / 60)} menit{k.duduk ? " · duduk" : ""}</span>
                {k.status ? (
                  <span className="text-12 text-muted-foreground">{k.status === "BENAR" ? "Benar main HP" : "Bukan / kerja"} · {k.dicekOleh}</span>
                ) : (
                  <form action={tandaiKejadian} className="ml-auto flex gap-2">
                    <input type="hidden" name="id" value={k.id} />
                    <button name="status" value="BENAR" className="h-8 rounded-md border border-red-500/40 px-3 text-12 font-medium text-red-600">Benar main HP</button>
                    <button name="status" value="BUKAN" className="h-8 rounded-md border px-3 text-12 font-medium">Bukan / kerja</button>
                  </form>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {k.fotoKeys.map((f, i) => (
                  <a key={f} href={fileUrl(f)} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element -- screenshot kejadian dari S3 */}
                    <img src={fileUrl(f)} alt={`Screenshot ${["awal", "tengah", "menit ke-5"][i] ?? i + 1}`} loading="lazy" className="aspect-video w-full rounded-md border object-cover" />
                  </a>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const hariIni = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10); // tanggal WIB
const LABEL = { tunggu: "Belum disapa", kasir: "Kasir kosong", ramai: "Kurang staf" };

/** Simulasi Kinerja Toko dari CCTV: contoh tampilan sebelum kamera Bardi tersambung. */
export default async function CctvSimulasiPage({ searchParams }: { searchParams: Promise<{ toko?: string }> }) {
  await requireReports();
  const sp = await searchParams;
  const toko: Toko = TOKO.includes(sp.toko as Toko) ? (sp.toko as Toko) : "Jogja";
  const tanggal = hariIni();
  const d = simulasi(toko, tanggal);
  const mx = Math.max(...d.perJam.map((p) => p.pengunjung)) * 1.15;
  const W = 720, H = 200, L = 30, B = 24, cw = (W - L) / JAM.length;
  const y = (v: number) => 8 + (H - B - 8) * (1 - v / mx);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-24 font-semibold">Kinerja Toko dari CCTV</h1>
          <p className="text-14 text-muted-foreground">Hari ini, Toko {toko}, jam 10.00–22.00.</p>
        </div>
        <div className="inline-flex rounded-md border p-0.5 text-14">
          {TOKO.map((t) => (
            <Link key={t} href={`/admin/cctv?toko=${t}`} className={`rounded px-3 py-1 font-medium ${t === toko ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{t}</Link>
          ))}
        </div>
      </div>

      {toko === "Jogja" && <DataJogja />}
      <RekapHp toko={toko} />

      <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-14">
        <b>Simulasi.</b> Semua angka di bawah ini data contoh, belum dari kamera. Nama staf disamarkan.
      </p>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Pengunjung masuk", String(d.pengunjung), "dihitung dari kamera pintu"],
          ["Rata-rata waktu sapa", `${d.sapa} detik`, "pelanggan masuk → staf mendekat"],
          ["Kasir dijaga", `${d.kasirDijaga}%`, "dari jam ada pelanggan di toko"],
          ["Kejadian perlu dicek", String(d.kejadian.length), "lihat daftar di bawah"],
        ].map(([l, v, s]) => (
          <div key={l} className="rounded-lg border bg-card p-4">
            <p className="text-12 text-muted-foreground">{l}</p>
            <p className="text-24 font-semibold tabular-nums">{v}</p>
            <p className="text-12 text-muted-foreground">{s}</p>
          </div>
        ))}
      </section>

      <section className="space-y-2 rounded-lg border bg-card p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-16 font-semibold">Pengunjung vs staf di lantai per jam</h2>
          <span className="flex gap-3 text-12 text-muted-foreground"><span><i className="mr-1 inline-block size-2.5 rounded-sm bg-muted-foreground/40" />Pengunjung</span><span><i className="mr-1 inline-block size-2.5 rounded-full bg-primary" />Staf</span></span>
        </div>
        <div className="overflow-x-auto">
          <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[480px] text-12" role="img" aria-label="Grafik pengunjung dan staf per jam">
            {d.perJam.map((p, i) => {
              const cx = L + cw * i + cw / 2;
              return (
                <g key={p.jam}>
                  <rect x={cx - cw * 0.3} y={y(p.pengunjung)} width={cw * 0.6} height={H - B - y(p.pengunjung)} rx={3} className="fill-muted-foreground/30"><title>{`${p.jam}.00: ${p.pengunjung} pengunjung, ${p.staf} staf`}</title></rect>
                  <text x={cx} y={y(p.pengunjung) - 4} textAnchor="middle" className="fill-muted-foreground">{p.pengunjung}</text>
                  <circle cx={cx} cy={y(p.staf * 3)} r={5} className="fill-primary" />
                  <text x={cx} y={H - 6} textAnchor="middle" className="fill-muted-foreground">{p.jam}</text>
                </g>
              );
            })}
            <polyline fill="none" strokeWidth={2} className="stroke-primary" points={d.perJam.map((p, i) => `${L + cw * i + cw / 2},${y(p.staf * 3)}`).join(" ")} />
          </svg>
        </div>
        <p className="text-12 text-muted-foreground">Titik staf diskalakan ×3 supaya sejajar dengan batang pengunjung. Jam dengan batang tinggi tapi titik rendah = butuh tambahan staf.</p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="overflow-x-auto rounded-lg border bg-card">
          <h2 className="p-4 pb-2 text-16 font-semibold">Per staf</h2>
          <table className="w-full text-14">
            <thead><tr className="border-b text-left text-12 text-muted-foreground"><th className="p-3 font-normal">Staf</th><th className="p-3 text-right font-normal">Di lantai</th><th className="p-3 text-right font-normal">Pelanggan dilayani</th><th className="p-3 text-right font-normal">Waktu sapa</th></tr></thead>
            <tbody className="[&>tr]:border-b [&>tr:last-child]:border-b-0">
              {d.staf.map((s) => (
                <tr key={s.nama}>
                  <td className="p-3 font-medium">{s.nama}</td>
                  <td className="p-3 text-right tabular-nums">{s.diLantai.toLocaleString("id-ID")} jam</td>
                  <td className="p-3 text-right tabular-nums">{s.dilayani}</td>
                  <td className={`p-3 text-right tabular-nums ${s.sapa > 40 ? "text-amber-600" : ""}`}>{s.sapa} detik</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="p-3 text-12 text-muted-foreground">Angka ini bahan diskusi, bukan nilai akhir. Keputusan tetap setelah melihat klipnya.</p>
        </section>

        <section className="rounded-lg border bg-card">
          <h2 className="p-4 pb-2 text-16 font-semibold">Kejadian perlu dicek</h2>
          {d.kejadian.length === 0 ? (
            <p className="p-4 text-14 text-muted-foreground">Tidak ada kejadian hari ini.</p>
          ) : (
            <ul className="divide-y text-14">
              {d.kejadian.map((k, i) => (
                <li key={i} className="flex items-start gap-3 px-4 py-2.5">
                  <span className="w-12 shrink-0 tabular-nums text-muted-foreground">{k.jam}</span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-12 font-semibold ${WARNA[k.jenis]}`}>{LABEL[k.jenis]}</span>
                  <span className="min-w-0 flex-1">{k.teks}</span>
                  <span className="shrink-0 text-12 text-muted-foreground">klip 30 detik</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="rounded-lg border bg-card p-4 text-14">
        <h2 className="mb-2 text-16 font-semibold">Sebelum dipakai sungguhan</h2>
        <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
          <li>Cek model kamera Bardi tiap toko: perlu RTSP/ONVIF atau Tuya Cloud untuk ambil video.</li>
          <li>Beri tahu karyawan secara tertulis: kamera dipakai untuk penilaian, apa yang diukur, video disimpan berapa lama (UU PDP).</li>
          <li>Pasang hitung orang (deteksi orang) di PC toko atau server; yang disimpan hanya angka & klip kejadian.</li>
        </ol>
      </section>
    </div>
  );
}

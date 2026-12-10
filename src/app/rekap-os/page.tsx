import type { ReactNode } from "react";
import { requireMenu } from "@/server/auth/akses";
import { ambilRekap, NAMA_KANAL } from "@/server/rekap";
import { durasi } from "@/lib/rekap";
import { TombolCetak } from "@/components/rekap/cetak";

export const metadata = { title: "Rekap Order Specialist · Tirtonichub" };

const C = { tua: "#2f5d6b", sedang: "#5b8f9c", muda: "#9cc5cc", abu: "#7a7f85", latar: "#eef4f5" };
const WARNA = [C.tua, C.sedang, C.muda, "#c9a227", C.abu, "#b5653f"];
const rp = (n: number) => "Rp" + Math.round(n).toLocaleString("id-ID");
const rpS = (n: number) => (n >= 1e9 ? `Rp${(n / 1e9).toFixed(1).replace(".", ",")} M` : n >= 1e6 ? `Rp${(n / 1e6).toFixed(1).replace(".", ",")} jt` : rp(n));
const num = (n: number) => n.toLocaleString("id-ID");
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "-");
const namaBulan = (b: string) => new Date(`${b}-01T00:00:00Z`).toLocaleDateString("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });

function Slide({ judul, sub, children, bulan, n }: { judul: string; sub?: string; children: ReactNode; bulan: string; n: number }) {
  return (
    <section className="slide">
      <header className="flex items-start justify-between">
        <div>
          <h2 className="text-[22px] font-bold" style={{ color: C.tua }}>{judul}</h2>
          {sub && <p className="text-[12px]" style={{ color: C.abu }}>{sub}</p>}
        </div>
        <Wordmark />
      </header>
      <div className="mt-5 flex-1">{children}</div>
      <footer className="flex items-center justify-between text-[10px]" style={{ color: C.abu }}>
        <span>Rekap Order Specialist · {namaBulan(bulan)} · hal. {n}</span>
        <span className="flex items-center gap-1.5"><img src="/logo-ball.png" alt="" className="size-3.5" />© {bulan.slice(0, 4)} Tirtonichub. All rights reserved.</span>
      </footer>
    </section>
  );
}

/** Logo "Tirtonichub." (bola putih + teks) di kotak hitam, pojok kanan atas tiap halaman. */
function Wordmark() {
  return (
    <span className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-black px-3 py-1.5">
      <img src="/logo-ball.png" alt="" className="size-5 invert" />
      <span className="text-[14px] font-semibold text-white">Tirtonichub.</span>
    </span>
  );
}

/** Sub-bagian dalam 1 halaman (2 topik per halaman supaya tidak ada halaman setengah kosong). */
function Sub({ judul, sub }: { judul: string; sub?: string }) {
  return (
    <div className="mt-6 mb-3 border-t pt-4" style={{ borderColor: C.latar }}>
      <h3 className="text-[16px] font-bold" style={{ color: C.tua }}>{judul}</h3>
      {sub && <p className="text-[11px]" style={{ color: C.abu }}>{sub}</p>}
    </div>
  );
}

function Kpi({ label, nilai, ket }: { label: string; nilai: string; ket?: string }) {
  return (
    <div className="rounded-xl p-4" style={{ background: C.latar }}>
      <p className="text-[11px] font-semibold uppercase" style={{ color: C.abu }}>{label}</p>
      <p className="mt-1 text-[26px] font-bold" style={{ color: C.tua }}>{nilai}</p>
      {ket && <p className="text-[11px]" style={{ color: C.abu }}>{ket}</p>}
    </div>
  );
}

function Batang({ data }: { data: { label: string; nilai: number; teks: string }[] }) {
  const max = Math.max(1, ...data.map((d) => d.nilai));
  return (
    <div className="space-y-2.5">
      {data.map((d, i) => (
        <div key={d.label} className="grid grid-cols-[130px_1fr_110px] items-center gap-3 text-[12px]">
          <span className="truncate font-medium">{d.label}</span>
          <div className="h-5 rounded" style={{ background: C.latar }}>
            <div className="h-5 rounded" style={{ width: `${(d.nilai / max) * 100}%`, background: WARNA[i % WARNA.length] }} />
          </div>
          <span className="text-right font-semibold tabular-nums">{d.teks}</span>
        </div>
      ))}
    </div>
  );
}

/** conic-gradient untuk donat: tiap irisan = porsi nilai. */
function irisan(data: { nilai: number }[], total: number) {
  const out: string[] = [];
  let a = 0;
  for (const [i, d] of data.entries()) {
    const b = a + (d.nilai / total) * 360;
    out.push(`${WARNA[i % WARNA.length]} ${a}deg ${b}deg`);
    a = b;
  }
  return out.join(", ");
}
const bulanSekarang = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);

function Donat({ data, tengah }: { data: { label: string; nilai: number }[]; tengah: string }) {
  const total = data.reduce((a, d) => a + d.nilai, 0) || 1;
  const stop = irisan(data, total);
  return (
    <div className="flex items-center gap-6">
      <div className="relative size-44 shrink-0 rounded-full" style={{ background: `conic-gradient(${stop || `${C.latar} 0deg 360deg`})` }}>
        <div className="absolute inset-7 flex items-center justify-center rounded-full bg-white text-center text-[13px] font-bold" style={{ color: C.tua }}>{tengah}</div>
      </div>
      <ul className="space-y-1.5 text-[12px]">
        {data.map((d, i) => (
          <li key={d.label} className="flex items-center gap-2">
            <span className="size-3 rounded-sm" style={{ background: WARNA[i % WARNA.length] }} />
            <span className="font-medium">{d.label}</span>
            <span style={{ color: C.abu }}>{pct(d.nilai, total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Tabel({ kolom, baris }: { kolom: string[]; baris: (string | number)[][] }) {
  return (
    <table className="w-full text-[12px]">
      <thead>
        <tr style={{ background: C.tua, color: "white" }}>
          {kolom.map((k, i) => <th key={k} className={`px-3 py-2 font-semibold ${i ? "text-right" : "text-left"}`}>{k}</th>)}
        </tr>
      </thead>
      <tbody>
        {baris.map((b, i) => (
          <tr key={i} style={{ background: i % 2 ? C.latar : "white" }}>
            {b.map((v, j) => <td key={j} className={`px-3 py-1.5 ${j ? "text-right tabular-nums" : "font-medium"}`}>{v}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const Catatan = ({ children }: { children: ReactNode }) => <p className="mt-3 text-[11px]" style={{ color: C.abu }}>{children}</p>;
const Error = ({ t }: { t?: string }) => <p className="rounded-lg p-3 text-[12px]" style={{ background: C.latar, color: C.abu }}>Data tidak tersedia: {t ?? "-"}</p>;

export default async function RekapOsPage({ searchParams }: { searchParams: Promise<{ bulan?: string }> }) {
  await requireMenu("rekap", "view");
  const q = (await searchParams).bulan ?? "";
  const bulan = /^\d{4}-(0[1-9]|1[0-2])$/.test(q) ? q : bulanSekarang();
  const r = await ambilRekap(bulan);
  const { chat, closing, pesanan, iklan, retur, komentar, ulasan } = r;
  const totalIklan = iklan.reduce((a, k) => ({ biaya: a.biaya + k.biaya, omzet: a.omzet + k.omzet }), { biaya: 0, omzet: 0 });
  let n = 1;
  const p = { bulan };

  return (
    <main className="rekap">
      <style>{`
        @page { size: A4 landscape; margin: 0; }
        body { background: #d9dfe1; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .rekap { color: #1f2a2e; font-family: inherit; }
        .slide { width: 297mm; height: 210mm; margin: 12px auto; padding: 14mm 16mm 9mm; background: white; display: flex; flex-direction: column; box-sizing: border-box; overflow: hidden; page-break-after: always; break-after: page; }
        @media print { body { background: white; } .slide { margin: 0; box-shadow: none; } .no-print { display: none !important; } }
      `}</style>
      <TombolCetak />

      <section className="slide" style={{ background: C.tua, color: "white" }}>
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <img src="/logo-ball.png" alt="" className="mb-5 size-20 rounded-full bg-white p-2" />
          <p className="text-[13px] tracking-[0.3em] opacity-80">TIRTONICHUB · LAPORAN RESMI</p>
          <h1 className="mt-3 text-[40px] font-bold">Rekap Order Specialist</h1>
          <p className="mt-2 text-[18px] opacity-90">{namaBulan(bulan)}</p>
          <p className="mt-1 text-[12px] opacity-70">Periode {r.from} s.d. {r.to} · dibuat {new Date(r.dibuat).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}</p>
        </div>
        <footer className="flex justify-end text-[10px] opacity-80">© {bulan.slice(0, 4)} Tirtonichub. All rights reserved.</footer>
      </section>

      <Slide judul="Ringkasan Bulan Ini" sub="Angka utama kinerja Order Specialist" n={++n} {...p}>
        <div className="grid grid-cols-3 gap-4">
          <Kpi label="Total chat" nilai={num(chat.total.chat)} ket={`${num(chat.total.pesan)} pesan masuk`} />
          <Kpi label="Rata-rata waktu balas" nilai={durasi(chat.total.rata)} ket={`median ${durasi(chat.total.median)}`} />
          <Kpi label="Chat closing" nilai={num(closing.chatClosing + closing.pesananChat)} ket={`${pct(closing.chatClosing + closing.pesananChat, chat.total.chat)} dari chat`} />
          <Kpi label="Jumlah pesanan" nilai={num(pesanan.order)} ket={`${num(pesanan.batal)} batal · ${num(pesanan.belumBayar)} belum bayar · ${num(pesanan.retur)} retur`} />
          <Kpi label="Omzet" nilai={rpS(pesanan.omzet)} ket="semua kanal, di luar batal / belum bayar / retur" />
          <Kpi label="Biaya iklan" nilai={rpS(totalIklan.biaya)} ket={totalIklan.biaya ? `ROAS ${(totalIklan.omzet / totalIklan.biaya).toFixed(1).replace(".", ",")}×` : "-"} />
        </div>
        <Sub judul="Pesanan & Omzet per Marketplace" sub="Pesanan dibuat di bulan ini; omzet di luar batal, belum bayar & retur" />
        <div className="grid grid-cols-[1fr_1.2fr] gap-8">
          <Donat data={pesanan.baris.map((b) => ({ label: NAMA_KANAL[b.platform] ?? b.platform, nilai: b.omzet }))} tengah={rpS(pesanan.omzet)} />
          <Tabel
            kolom={["Kanal", "Pesanan", "Omzet", "Porsi", "Batal", "Belum bayar", "Retur"]}
            baris={[...pesanan.baris.map((b) => [NAMA_KANAL[b.platform] ?? b.platform, num(b.order), rp(b.omzet), pct(b.omzet, pesanan.omzet), num(b.batal), num(b.belumBayar), num(b.retur)]), ["Total", num(pesanan.order), rp(pesanan.omzet), "100%", num(pesanan.batal), num(pesanan.belumBayar), num(pesanan.retur)]]}
          />
        </div>
      </Slide>

      <Slide judul="Jumlah Chat per Kanal" sub="Percakapan dengan minimal 1 pesan masuk dari pelanggan" n={++n} {...p}>
        <div className="grid grid-cols-2 gap-8">
          <Batang data={chat.baris.map((b) => ({ label: b.label, nilai: b.chat, teks: `${num(b.chat)} chat` }))} />
          <Tabel kolom={["Kanal", "Chat", "Pesan masuk"]} baris={[...chat.baris.map((b) => [b.label, num(b.chat), num(b.pesan)]), ["Total", num(chat.total.chat), num(chat.total.pesan)]]} />
        </div>
        {chat.mulaiMp && new Date(chat.mulaiMp) > new Date(`${bulan}-01T00:00:00+07:00`) && (
          <Catatan>Chat Shopee & Tokopedia mulai direkam {new Date(chat.mulaiMp).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" })}; data sebelum tanggal itu tidak tersedia.</Catatan>
        )}
      </Slide>

      <Slide judul="Rata-rata Waktu Balas" sub="Dari pesan pelanggan pertama yang menunggu sampai dibalas admin (balasan otomatis tidak dihitung)" n={++n} {...p}>
        <div className="grid grid-cols-2 gap-8">
          <Batang data={chat.baris.filter((b) => b.rata !== null).map((b) => ({ label: b.label, nilai: b.rata ?? 0, teks: durasi(b.rata) }))} />
          <Tabel kolom={["Kanal", "Rata-rata", "Median", "Dibalas", "Tak dibalas ≤24 jam"]} baris={chat.baris.map((b) => [b.label, durasi(b.rata), durasi(b.median), num(b.dibalas), num(b.tidakDibalas)])} />
        </div>
        <Catatan>Semakin pendek batang, semakin cepat balasan. Rata-rata semua kanal: {durasi(chat.total.rata)}.</Catatan>
      </Slide>

      <Slide judul="Chat yang Closing" sub="Inquiry (kirim produk di Inbox) yang closing + pesanan chat yang lunas" n={++n} {...p}>
        <div className="grid grid-cols-4 gap-4">
          <Kpi label="Inquiry closing" nilai={num(closing.chatClosing)} ket={rpS(closing.omzetInquiry)} />
          <Kpi label="Pesanan chat lunas" nilai={num(closing.pesananChat)} ket={rpS(closing.omzetPesananChat)} />
          <Kpi label="Total closing" nilai={num(closing.chatClosing + closing.pesananChat)} />
          <Kpi label="Closing rate" nilai={pct(closing.chatClosing + closing.pesananChat, chat.total.chat)} ket="dari total chat" />
        </div>
        <div className="mt-4 max-w-xl">
          <Batang data={Object.entries(closing.perKanal).map(([k, v]) => ({ label: NAMA_KANAL[k] ?? k, nilai: v, teks: `${num(v)} closing` }))} />
        </div>
        <Sub judul="Komentar Instagram" sub="Komentar di postingan IG yang masuk ke Inbox" />
        <div className="grid grid-cols-3 gap-4">
          <Kpi label="Komentar masuk" nilai={num(komentar.komentar)} />
          <Kpi label="Akun berkomentar" nilai={num(komentar.orang)} />
          <Kpi label="Dibalas" nilai={num(komentar.dibalas)} ket={`${pct(komentar.dibalas, komentar.orang)} dari akun berkomentar`} />
        </div>
        {komentar.contoh.length > 0 && (
          <div className="mt-6">
            <p className="mb-2 text-[12px] font-semibold" style={{ color: C.tua }}>Contoh komentar terbaru</p>
            <ul className="space-y-1.5 text-[12px]">{komentar.contoh.map((t, i) => <li key={i} className="rounded-lg px-3 py-2" style={{ background: C.latar }}>“{t}”</li>)}</ul>
          </div>
        )}
      </Slide>

      <Slide judul="Performa Iklan" sub="Biaya, omzet dari iklan, dan ROAS per platform" n={++n} {...p}>
        <Tabel
          kolom={["Platform", "Biaya", "Omzet iklan", "ROAS", "Order", "Klik", "Impresi"]}
          baris={iklan.map((k) => (k.ok ? [k.kanal, rp(k.biaya), rp(k.omzet), k.biaya ? `${(k.omzet / k.biaya).toFixed(1).replace(".", ",")}×` : "-", num(k.order), k.klik ? num(k.klik) : "-", k.impresi ? num(k.impresi) : "-"] : [k.kanal, `– ${k.error ?? "tidak tersedia"}`, "", "", "", "", ""]))}
        />
        <div className="mt-5 grid grid-cols-2 gap-6">
          {iklan.filter((k) => k.ok && k.kampanye.length).slice(0, 4).map((k) => (
            <div key={k.kanal}>
              <p className="mb-1.5 text-[12px] font-semibold" style={{ color: C.tua }}>Top kampanye {k.kanal}</p>
              <Tabel kolom={["Kampanye", "Biaya", "Omzet", "Order"]} baris={k.kampanye.slice(0, 3).map((c) => [c.nama.slice(0, 40), rpS(c.biaya), rpS(c.omzet), num(c.order)])} />
            </div>
          ))}
        </div>
      </Slide>

      <Slide judul="Retur & Pengembalian" sub="Pengajuan retur yang dibuat di bulan ini" n={++n} {...p}>
        <div className="grid grid-cols-2 gap-8">
          {(["shopee", "tokopedia"] as const).map((k) => {
            const x = retur[k];
            return (
              <div key={k} className="space-y-3">
                <p className="text-[14px] font-bold" style={{ color: C.tua }}>{k === "shopee" ? "Shopee" : "Tokopedia"}</p>
                {!x.ok ? <Error t={x.error} /> : (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <Kpi label="Jumlah retur" nilai={num(x.jumlah)} />
                      <Kpi label="Total refund" nilai={rpS(x.refund)} />
                    </div>
                    {x.alasan.length > 0 && <Tabel kolom={["Alasan teratas", "Jumlah"]} baris={x.alasan.map((a) => [a.teks.slice(0, 50), num(a.n)])} />}
                    {x.produk.length > 0 && <Tabel kolom={["Produk paling sering diretur", "Jumlah"]} baris={x.produk.map((a) => [a.nama.slice(0, 50), num(a.n)])} />}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </Slide>

      <Slide judul="Ulasan Marketplace" sub="Ulasan pembeli yang masuk di bulan ini" n={++n} {...p}>
        <div className="grid grid-cols-2 gap-8">
          <div className="space-y-3">
            <p className="text-[14px] font-bold" style={{ color: C.tua }}>Shopee</p>
            {!ulasan.shopee.ok ? <Error t={ulasan.shopee.error} /> : (
              <>
                <div className="grid grid-cols-3 gap-3">
                  <Kpi label="Ulasan" nilai={num(ulasan.shopee.jumlah)} />
                  <Kpi label="Rata-rata" nilai={ulasan.shopee.rata ? `${ulasan.shopee.rata.toFixed(2).replace(".", ",")} ★` : "-"} />
                  <Kpi label="Belum dibalas" nilai={num(ulasan.shopee.belumDibalas)} />
                </div>
                <Batang data={[5, 4, 3, 2, 1].map((b) => ({ label: `${b} bintang`, nilai: ulasan.shopee.ok ? ulasan.shopee.bintang[b - 1] : 0, teks: num(ulasan.shopee.ok ? ulasan.shopee.bintang[b - 1] : 0) }))} />
                {ulasan.shopee.buruk.length > 0 && (
                  <ul className="space-y-1.5 text-[11px]">{ulasan.shopee.buruk.map((u, i) => <li key={i} className="rounded-lg px-3 py-1.5" style={{ background: C.latar }}>{"★".repeat(u.rating)} “{u.teks}”</li>)}</ul>
                )}
              </>
            )}
          </div>
          <div className="space-y-3">
            <p className="text-[14px] font-bold" style={{ color: C.tua }}>Tokopedia</p>
            <Error t={ulasan.tokopedia.error} />
          </div>
        </div>
      </Slide>

    </main>
  );
}

"use client";
import { useEffect, useMemo, useState } from "react";
import { AlertCircle, ArrowLeft, ArrowRight, BookOpen, Bookmark, Boxes, Check, GitBranch, Home, LogOut, Map as MapIcon, Search, Sparkles, X } from "lucide-react";
import { logoutAction } from "@/server/actions/auth";
import { avatarColor } from "@/lib/avatar-color";
import { MATERI_PRODUK, MATERI_SOP, ROADMAP, SDM_ROLES, WORKFLOW, type SdmRole, type Topik, type Workflow } from "@/lib/sdm";
import type { KategoriToko } from "@/server/sdm-katalog";

type Status = "selesai" | "belajar" | "lewati";
const STATUS: { key: Status; label: string }[] = [
  { key: "belajar", label: "Belajar" },
  { key: "selesai", label: "Selesai" },
  { key: "lewati", label: "Lewati" },
];
const BIRU = "#2b78e4";
const rp = (n: number) => "Rp" + n.toLocaleString("id-ID");

// ponytail: progres & bookmark di perangkat (localStorage per user); pindah ke DB saat ada kuis & laporan progres tim.
function useSimpan<T>(kunci: string, awal: T) {
  const [v, setV] = useState<T>(awal);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- baca localStorage setelah hydrate
    try { const x = localStorage.getItem(kunci); if (x) setV(JSON.parse(x)); } catch { /* kosong */ }
  }, [kunci]);
  const ubah = (f: (x: T) => T) => setV((x) => { const n = f(x); localStorage.setItem(kunci, JSON.stringify(n)); return n; });
  return [v, ubah] as const;
}

const idTopik = (ts: Topik[]) => ts.flatMap((b) => [b.id, ...(b.sub ?? []).map((s) => s.id)]);
const WARNA: Record<Topik["j"], string> = { inti: "bg-[#2b2b2b] text-white", saran: "bg-[#ffe599] text-black", opsional: "bg-[#f3f4f6] text-black" };

function Kotak({ topik, status, onClick, style }: { topik: Topik; status?: Status; onClick: () => void; style?: React.CSSProperties }) {
  return (
    <button onClick={onClick} style={style} className={`flex items-center justify-center rounded-md border-2 border-black px-3 text-center text-14 font-medium leading-tight transition-[filter] hover:brightness-110 ${WARNA[topik.j]} ${status === "selesai" ? "line-through decoration-2 opacity-60" : status === "lewati" ? "line-through opacity-35" : ""} ${style ? "absolute" : "relative w-full py-2.5"}`}>
      <span className="line-clamp-2">{topik.judul}</span>
      {status === "selesai" && <Check className="absolute -right-2 -top-2 h-5 w-5 rounded-full bg-green-600 p-0.5 text-white" />}
      {status === "belajar" && <span className="absolute -right-1.5 -top-1.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-amber-500" />}
    </button>
  );
}

// Peta gaya roadmap.sh: tulang tengah biru, topik utama di tengah, subtopik di kiri/kanan dengan garis titik melengkung.
// ponytail: tata letak koordinat tetap (lebar 960, gulir horizontal di HP) — cukup untuk ≤8 subtopik per bagian.
const W = 960, NW = 240, NH = 44, LANGKAH = 52, CX = W / 2, KIRI = 24, KANAN = W - 24 - NW;
function Peta({ judul, bagian, p, buka }: { judul: string; bagian: Topik[]; p: Record<string, Status>; buka: (t: Topik) => void }) {
  const baris: { b: Topik; y: number; h: number; kiri: Topik[]; kanan: Topik[] }[] = [];
  let y = 96;
  bagian.forEach((b, i) => {
    const sub = b.sub ?? [];
    // ≤4 subtopik: satu sisi (bergantian per bagian); lebih dari itu dibagi dua sisi.
    const [kiri, kanan] = sub.length > 4 ? [sub.filter((_, k) => k % 2 === 0), sub.filter((_, k) => k % 2 === 1)] : i % 2 ? [sub, []] : [[], sub];
    const h = Math.max(Math.max(kiri.length, kanan.length) * LANGKAH, LANGKAH) + 28;
    baris.push({ b, y, h, kiri, kanan });
    y += h;
  });
  const tinggi = y + 40;
  const pusat = (r: (typeof baris)[number]) => r.y + r.h / 2;
  const posSub = (r: (typeof baris)[number], n: number, k: number) => pusat(r) - (n * LANGKAH - 8) / 2 + k * LANGKAH;
  return (
    <div className="overflow-x-auto">
      <div className="relative mx-auto" style={{ width: W, height: tinggi }}>
        <svg className="pointer-events-none absolute inset-0" width={W} height={tinggi}>
          {baris.length > 0 && <line x1={CX} x2={CX} y1={56} y2={pusat(baris[baris.length - 1])} stroke={BIRU} strokeWidth={4} />}
          {baris.flatMap((r) => [
            ...r.kiri.map((s, k) => { const sy = posSub(r, r.kiri.length, k) + NH / 2, x0 = CX - NW / 2, x1 = KIRI + NW; return <path key={s.id} d={`M${x0},${pusat(r)} C${(x0 + x1) / 2},${pusat(r)} ${(x0 + x1) / 2},${sy} ${x1},${sy}`} fill="none" stroke={BIRU} strokeWidth={3} strokeDasharray="0.1 7" strokeLinecap="round" />; }),
            ...r.kanan.map((s, k) => { const sy = posSub(r, r.kanan.length, k) + NH / 2, x0 = CX + NW / 2, x1 = KANAN; return <path key={s.id} d={`M${x0},${pusat(r)} C${(x0 + x1) / 2},${pusat(r)} ${(x0 + x1) / 2},${sy} ${x1},${sy}`} fill="none" stroke={BIRU} strokeWidth={3} strokeDasharray="0.1 7" strokeLinecap="round" />; }),
          ])}
        </svg>
        <p className="absolute left-0 right-0 top-4 text-center text-[28px] font-bold tracking-tight text-black">{judul}</p>
        {baris.map((r) => (
          <div key={r.b.id}>
            <Kotak topik={r.b} status={p[r.b.id]} onClick={() => buka(r.b)} style={{ left: CX - NW / 2, top: pusat(r) - NH / 2, width: NW, height: NH }} />
            {r.kiri.map((s, k) => <Kotak key={s.id} topik={s} status={p[s.id]} onClick={() => buka(s)} style={{ left: KIRI, top: posSub(r, r.kiri.length, k), width: NW, height: NH }} />)}
            {r.kanan.map((s, k) => <Kotak key={s.id} topik={s} status={p[s.id]} onClick={() => buka(s)} style={{ left: KANAN, top: posSub(r, r.kanan.length, k), width: NW, height: NH }} />)}
          </div>
        ))}
      </div>
    </div>
  );
}

function Legenda() {
  return (
    <div className="flex flex-wrap gap-4 text-14 text-black/60">
      {([["inti", "Wajib"], ["saran", "Disarankan"], ["opsional", "Opsional"]] as const).map(([j, l]) => (
        <span key={j} className="flex items-center gap-2"><span className={`h-4 w-6 rounded border-2 border-black ${WARNA[j]}`} />{l}</span>
      ))}
    </div>
  );
}

function FlowWorkflow({ w, peran }: { w: Workflow; peran: SdmRole | null }) {
  const label = (k: SdmRole) => SDM_ROLES.find((r) => r.key === k)?.label ?? k;
  return (
    <div className="mx-auto max-w-xl py-4">
      <div className="rounded-md border-2 border-black bg-[#ffe599] px-4 py-3 text-center text-black">
        <p className="text-12 text-black/60">{w.sistem}</p>
        <p className="font-semibold">{w.judul}</p>
      </div>
      {w.langkah.map((l, i) => {
        const aku = !peran || l.siapa.includes(peran) || l.siapa.includes("semua");
        return (
          <div key={i}>
            <div className="mx-auto h-6 w-[3px]" style={{ background: BIRU }} />
            <div className={`rounded-md border-2 border-black px-4 py-3 text-14 text-black ${aku ? "bg-[#fdf0d5]" : "bg-white opacity-60"}`}>
              <div className="mb-1 flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-12 text-black/50">{i + 1}</span>
                {l.siapa.length ? l.siapa.map((s) => <span key={s} className="rounded border border-black/20 px-1.5 text-12">{label(s)}</span>) : <span className="rounded border border-black/20 px-1.5 text-12">Otomatis (sistem)</span>}
                {l.menu && <span className="ml-auto text-12 text-black/50">{l.menu}</span>}
              </div>
              {l.teks}
            </div>
          </div>
        );
      })}
      {w.salah?.length ? (
        <>
          <div className="mx-auto h-6 w-[3px]" style={{ background: BIRU }} />
          <div className="rounded-md border-2 border-dashed border-red-500 bg-red-50 px-4 py-3 text-14 text-black">
            <p className="mb-1 font-medium text-red-700">Kesalahan yang sering terjadi</p>
            <ul className="list-disc space-y-1 pl-5">{w.salah.map((s) => <li key={s}>{s}</li>)}</ul>
          </div>
        </>
      ) : null}
    </div>
  );
}

type Lihat = { k: "index" } | { k: "role"; id: SdmRole } | { k: "materi"; id: string } | { k: "wf"; id: string } | { k: "katalog"; id: string };

export function SdmClient({ userId, awal, katalog, user }: { userId: string; awal: SdmRole; katalog: KategoriToko[]; user: { fullName: string; email: string } }) {
  const [menu, setMenu] = useState(false);
  const [p, ubahP] = useSimpan<Record<string, Status>>(`sdm:${userId}`, {});
  const [tanda, ubahTanda] = useSimpan<string[]>(`sdm-tanda:${userId}`, []);
  const [cek, ubahCek] = useSimpan<Record<string, boolean>>(`sdm-cek:${userId}`, {});
  const [kat, setKat] = useState<SdmRole>(awal);
  const [q, setQ] = useState("");
  const [lihat, setLihat] = useState<Lihat>({ k: "index" });
  const [aktif, setAktif] = useState<Topik | null>(null);
  const [cari, setCari] = useState("");

  const materi = useMemo(() => { const m = new Map<string, Topik>(); for (const t of [...MATERI_PRODUK, ...MATERI_SOP, ...Object.values(ROADMAP).flatMap((r) => r.bagian)]) m.set(t.id, t); return m; }, []);
  const progres = (ts: Topik[]) => { const ids = idTopik(ts); return { n: ids.filter((id) => p[id] === "selesai" || p[id] === "lewati").length, dari: ids.length }; };
  const saya = progres(ROADMAP[awal].bagian);

  // Kolom kiri = role; kanan = materi role itu (peta lengkap, materi, workflow, katalog).
  type Kartu = { id: string; judul: string; ket?: string; buka: Lihat };
  const kartuRole = (r: SdmRole): { judul: string; id: string; list: Kartu[] }[] => {
    const rm = ROADMAP[r], g = progres(rm.bagian);
    return [
      { judul: "Peta belajar", id: "sdm-peta", list: [{ id: `role:${r}`, judul: `Peta lengkap ${rm.judul}`, ket: `${g.n}/${g.dari}`, buka: { k: "role", id: r } }] },
      { judul: "Materi", id: "sdm-materi", list: rm.bagian.map((m) => { const x = progres([m]); return { id: `m:${m.id}`, judul: m.judul, ket: `${x.n}/${x.dari}`, buka: { k: "materi", id: m.id } as Lihat }; }) },
      { judul: "Workflow sistem", id: "sdm-wf", list: WORKFLOW.filter((w) => r === "semua" || w.langkah.some((l) => l.siapa.includes(r) || l.siapa.includes("semua"))).map((w) => ({ id: `wf:${w.id}`, judul: w.judul, ket: w.sistem, buka: { k: "wf", id: w.id } as Lihat })) },
      { judul: "Katalog toko", id: "sdm-kt", list: katalog.map((c) => ({ id: `kt:${c.key}`, judul: c.label, ket: `${c.model.length} model`, buka: { k: "katalog", id: c.key } as Lihat })) },
    ];
  };
  const bagianIni = kartuRole(kat);
  const cocok = (x: Kartu) => !q || x.judul.toLowerCase().includes(q.toLowerCase());

  const kembali = () => { setLihat({ k: "index" }); setCari(""); };
  const nav = (ikon: React.ReactNode, label: string, on: boolean, f: () => void) => (
    <button onClick={f} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-16 transition-colors ${on ? "bg-white/10 text-white" : "text-white/70 hover:text-white"}`}>{ikon}{label}</button>
  );
  const ke = (id: string) => { setLihat({ k: "index" }); setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 0); };

  let isi: React.ReactNode;
  if (lihat.k === "index") {
    isi = (
      <div className="grid min-h-full md:grid-cols-[260px_1fr]">
        <aside className="border-b border-black/10 p-4 md:border-b-0 md:border-r md:p-6">
          {SDM_ROLES.map((c) => (
            <button key={c.key} onClick={() => setKat(c.key)} className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-16 ${kat === c.key ? "bg-black/[0.06] font-medium text-black" : "text-black/70 hover:text-black"}`}>
              {c.label}<span className="font-mono text-14 text-black/40">{kartuRole(c.key).reduce((n, b) => n + b.list.length, 0)}</span>
            </button>
          ))}
        </aside>
        <div>
          <div className="flex flex-col gap-4 border-b border-black/10 p-6 md:flex-row md:items-end md:justify-between md:p-10">
            <div>
              <h1 className="text-[36px] font-bold leading-tight tracking-tight text-black md:text-[48px]">Roadmap Tirtonic</h1>
              <p className="mt-1 text-18 text-black/55">{ROADMAP[kat].judul} · {ROADMAP[kat].ringkas}</p>
            </div>
            <label className="flex w-full items-center gap-2 rounded-lg border border-black/15 px-3 py-2.5 md:w-80">
              <Search className="h-4 w-4 text-black/40" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari materi" className="w-full bg-transparent text-16 text-black outline-none placeholder:text-black/40" />
            </label>
          </div>
          <div className="space-y-8 p-6 md:p-10">
            {bagianIni.map((b, bi) => {
              const list = b.list.filter(cocok);
              if (!list.length) return null;
              return (
                <section key={b.judul} id={b.id} className="scroll-mt-4">
                  <h2 className="mb-3 text-16 font-medium text-black/55">{b.judul}</h2>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {list.map((x) => (
                      <div key={x.id} className="relative">
                        <button onClick={() => setLihat(x.buka)} className="flex w-full items-center justify-between gap-3 rounded-lg border border-black/15 bg-white px-4 py-3.5 pr-12 text-left text-16 text-black transition-colors hover:border-black/40">
                          <span className="truncate">{x.judul}</span>
                          {x.ket && <span className="shrink-0 font-mono text-12 text-black/40">{x.ket}</span>}
                        </button>
                        <button onClick={() => ubahTanda((t) => (t.includes(x.id) ? t.filter((y) => y !== x.id) : [...t, x.id]))} aria-label="Tandai" className="absolute right-3 top-3 text-black/30 hover:text-black">
                          <Bookmark className={`h-4 w-4 ${tanda.includes(x.id) ? "fill-black text-black" : ""}`} />
                        </button>
                      </div>
                    ))}
                  </div>
                  {bi === 1 && (
                    <a href="/lapor" className="mt-2.5 flex items-center gap-3 rounded-lg border border-[#facc15] bg-[#fef9c3] px-4 py-3.5 text-16 text-black">
                      <Sparkles className="h-4 w-4 text-amber-600" /><span className="font-medium">Materi yang kamu butuhkan belum ada?</span><span className="text-black/60">Usulkan lewat Lapor</span><ArrowRight className="ml-auto h-4 w-4 text-amber-700" />
                    </a>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      </div>
    );
  } else {
    const kepala = (judul: string, ket: string, extra?: React.ReactNode) => (
      <div className="border-b border-black/10 p-6 md:p-10">
        <button onClick={kembali} className="mb-4 flex items-center gap-1.5 text-14 text-black/55 hover:text-black"><ArrowLeft className="h-4 w-4" />Semua roadmap</button>
        <h1 className="text-[32px] font-bold leading-tight tracking-tight text-black md:text-[44px]">{judul}</h1>
        <p className="mt-1 text-18 text-black/55">{ket}</p>
        {extra}
      </div>
    );
    const bar = (g: { n: number; dari: number }) => (
      <div className="mt-5 max-w-xl">
        <p className="mb-1.5 text-14 tabular-nums text-black/55">{g.n} dari {g.dari} selesai</p>
        <div className="h-2 overflow-hidden rounded-full bg-black/10"><div className="h-full bg-green-600 transition-[width]" style={{ width: `${(g.n / Math.max(1, g.dari)) * 100}%` }} /></div>
      </div>
    );
    if (lihat.k === "role") {
      const rm = ROADMAP[lihat.id];
      isi = <>{kepala(rm.judul, rm.ringkas, bar(progres(rm.bagian)))}<div className="bg-[#f8fafc] p-4 md:p-8"><Legenda /><Peta judul={rm.judul} bagian={rm.bagian} p={p} buka={setAktif} /></div></>;
    } else if (lihat.k === "materi") {
      const m = materi.get(lihat.id)!;
      isi = <>{kepala(m.judul, m.r, bar(progres([m])))}<div className="bg-[#f8fafc] p-4 md:p-8"><Legenda /><Peta judul={m.judul} bagian={[m]} p={p} buka={setAktif} /></div></>;
    } else if (lihat.k === "wf") {
      const w = WORKFLOW.find((x) => x.id === lihat.id)!;
      isi = <>{kepala(w.judul, `${w.sistem} · ${w.ringkas}`)}<div className="p-4 md:p-8"><FlowWorkflow w={w} peran={kat === "semua" ? null : kat} /></div></>;
    } else {
      const c = katalog.find((x) => x.key === lihat.id)!;
      const list = c.model.filter((x) => !cari || x.nama.toLowerCase().includes(cari.toLowerCase()));
      isi = (
        <>
          {kepala(`Katalog ${c.label}`, `${c.model.length} model yang ada stoknya di toko (dari Accurate)`, (
            <label className="mt-5 flex max-w-md items-center gap-2 rounded-lg border border-black/15 px-3 py-2.5">
              <Search className="h-4 w-4 text-black/40" /><input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari model" className="w-full bg-transparent text-16 text-black outline-none placeholder:text-black/40" />
            </label>
          ))}
          <div className="overflow-x-auto p-4 md:p-8">
            <table className="w-full text-14 text-black">
              <thead><tr className="border-b border-black/10 text-left text-black/55"><th className="py-2 pr-3 font-medium">Model</th><th className="px-3 font-medium">Varian</th><th className="px-3 text-right font-medium">Jogja</th><th className="px-3 text-right font-medium">Solo</th><th className="px-3 text-right font-medium">Semarang</th><th className="pl-3 text-right font-medium">Harga</th></tr></thead>
              <tbody>
                {list.slice(0, 400).map((x) => (
                  <tr key={x.nama} className="border-b border-black/5">
                    <td className="py-2.5 pr-3">{x.nama}</td><td className="px-3 tabular-nums text-black/55">{x.varian}</td>
                    {[x.jogja, x.solo, x.semarang].map((n, i) => <td key={i} className={`px-3 text-right tabular-nums ${n ? "" : "text-black/25"}`}>{n}</td>)}
                    <td className="whitespace-nowrap pl-3 text-right tabular-nums">{x.min ? (x.min === x.max ? rp(x.min) : `${rp(x.min)} – ${rp(x.max)}`) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list.length > 400 && <p className="mt-3 text-14 text-black/50">Menampilkan 400 dari {list.length}. Persempit dengan pencarian.</p>}
          </div>
        </>
      );
    }
  }

  return (
    <div className="flex min-h-dvh flex-col gap-3 bg-[#111827] p-3 md:flex-row md:gap-0 md:p-0">
      <aside className="flex shrink-0 flex-col md:sticky md:top-0 md:h-dvh md:w-64 md:p-4">
        <div className="mb-4 flex items-center justify-between px-1 md:mb-6">
          <span className="flex items-baseline gap-2 text-white">
            <span className="text-24 font-bold tracking-tight">SDM++</span>
            <span className="text-18 font-light tracking-wide text-white/70">Tirtonic</span>
          </span>
        </div>
        <nav className="flex gap-1 overflow-x-auto md:flex-col">
          {nav(<MapIcon className="h-5 w-5" />, "Roadmap", lihat.k === "index" || lihat.k === "role" || lihat.k === "materi", () => ke("sdm-peta"))}
          {nav(<GitBranch className="h-5 w-5" />, "Workflow", lihat.k === "wf", () => ke("sdm-wf"))}
          {nav(<Boxes className="h-5 w-5" />, "Katalog toko", lihat.k === "katalog", () => ke("sdm-kt"))}
        </nav>
        {/* Kapsul akun seperti sidebar Hub: klik → menu ke atas */}
        <div className="relative mt-auto hidden pt-6 md:block">
          {menu && (
            <nav onClick={() => setMenu(false)} className="mb-2 flex flex-col gap-0.5 rounded-2xl border border-white/10 bg-[#1f2937] p-2 text-14 text-white/80 shadow-lg">
              <button onClick={() => setLihat({ k: "role", id: awal })} className="flex items-center gap-3 rounded-md px-3 py-2 text-left hover:bg-white/10 hover:text-white">
                <Sparkles className="h-[18px] w-[18px]" /><span className="min-w-0 flex-1">Lanjut belajar<span className="block text-12 text-white/50">{ROADMAP[awal].judul} · {saya.n}/{saya.dari} selesai · {tanda.length} ditandai</span></span>
              </button>
              <a href="/beranda" className="flex items-center gap-3 rounded-md px-3 py-2 hover:bg-white/10 hover:text-white"><Home className="h-[18px] w-[18px]" />Kembali ke Hub</a>
              <a href="/lapor" className="flex items-center gap-3 rounded-md px-3 py-2 hover:bg-white/10 hover:text-white"><AlertCircle className="h-[18px] w-[18px]" />Lapor materi</a>
              <button onClick={() => logoutAction()} className="flex items-center gap-3 rounded-md px-3 py-2 text-left hover:bg-white/10 hover:text-white"><LogOut className="h-[18px] w-[18px]" />Keluar</button>
            </nav>
          )}
          <button onClick={() => setMenu((v) => !v)} className="flex w-full items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-2 py-2 text-left shadow-lg transition-colors hover:bg-white/10">
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-12 font-semibold ${avatarColor(user.fullName)}`}>{user.fullName.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-14 font-medium text-white">{user.fullName}</span>
              <span className="block truncate text-12 text-white/50">{user.email}</span>
            </span>
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-hidden rounded-2xl bg-white md:my-3 md:mr-3">{isi}</main>

      {aktif && (() => {
        const cekList = aktif.c ?? [];
        const ok = cekList.filter((_, i) => cek[`${aktif.id}:${i}`]).length;
        const setStatus = (st: Status) => ubahP((x) => { const n = { ...x }; if (n[aktif.id] === st) delete n[aktif.id]; else n[aktif.id] = st; return n; });
        return (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setAktif(null)}>
            <div className="h-full w-full max-w-2xl overflow-y-auto bg-white p-6 text-black shadow-xl md:p-8" onClick={(e) => e.stopPropagation()}>
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 rounded-md bg-black px-2.5 py-1 text-14 font-medium text-white"><BookOpen className="h-4 w-4" />Ringkasan</span>
                <div className="flex items-center gap-2">
                  <div className="flex overflow-hidden rounded-md border border-black/15 text-14">
                    {STATUS.map((st, i) => (
                      <button key={st.key} onClick={() => setStatus(st.key)} className={`flex items-center gap-1.5 px-2.5 py-1 ${i ? "border-l border-black/15" : ""} ${p[aktif.id] === st.key ? "bg-black text-white" : "hover:bg-black/5"}`}>
                        {st.key === "belajar" ? <BookOpen className="h-3.5 w-3.5" /> : st.key === "selesai" ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}{st.label}
                      </button>
                    ))}
                  </div>
                  <button onClick={() => setAktif(null)} aria-label="Tutup" className="rounded-md border border-black/15 p-1 hover:bg-black/5"><X className="h-4 w-4" /></button>
                </div>
              </div>
              <h2 className="text-[32px] font-bold leading-tight tracking-tight">{aktif.judul}</h2>
              <p className="mt-3 text-16 leading-relaxed text-black/75">{aktif.r}</p>
              {aktif.k?.length ? <div className="mt-4 flex flex-wrap gap-2">{aktif.k.map((k) => <span key={k} className="rounded-md bg-black/[0.05] px-2.5 py-1 text-14">{k}</span>)}</div> : null}
              {aktif.isi?.length ? (
                <div className="mt-6">
                  <p className="mb-2 text-18 font-semibold">Poin penting</p>
                  <ul className="list-disc space-y-2 pl-5 text-16 leading-relaxed">{aktif.isi.map((x) => <li key={x}>{x}</li>)}</ul>
                </div>
              ) : null}
              {aktif.bab?.map((b) => (
                <div key={b.h} className="mt-6">
                  <p className="mb-2 text-18 font-semibold">{b.h}</p>
                  <ul className="list-disc space-y-2 pl-5 text-16 leading-relaxed">{b.isi.map((x) => <li key={x}>{x}</li>)}</ul>
                </div>
              ))}
              {aktif.dialog?.length ? (
                <div className="mt-6">
                  <p className="mb-2 text-18 font-semibold">Contoh percakapan</p>
                  <div className="flex flex-col gap-2 rounded-lg bg-black/[0.03] p-3">
                    {aktif.dialog.map(([siapa, kata], i) => (
                      <div key={i} className={`max-w-[85%] rounded-lg px-3 py-2 text-14 ${siapa === "Sales" ? "self-end bg-[#2b2b2b] text-white" : "self-start border border-black/10 bg-white"}`}>
                        <span className={`block text-12 ${siapa === "Sales" ? "text-white/60" : "text-black/50"}`}>{siapa}</span>{kata}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
              {aktif.salah?.length ? (
                <div className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4">
                  <p className="mb-2 text-16 font-semibold text-red-700">Kesalahan yang sering terjadi</p>
                  <ul className="list-disc space-y-1.5 pl-5 text-14 leading-relaxed">{aktif.salah.map((x) => <li key={x}>{x}</li>)}</ul>
                </div>
              ) : null}
              {(() => {
                // Contoh barang di toko: model yang namanya memuat kata di `cari`, stok terbanyak dulu.
                const kata = (aktif.cari ?? []).map((x) => x.toLowerCase());
                if (!kata.length) return null;
                const semua = katalog.flatMap((c) => c.model);
                const hasil = semua.filter((m) => kata.some((x) => m.nama.toLowerCase().includes(x))).sort((a, b) => b.jogja + b.solo + b.semarang - (a.jogja + a.solo + a.semarang)).slice(0, 8);
                if (!hasil.length) return null;
                return (
                  <div className="mt-6">
                    <p className="mb-2 text-18 font-semibold">Contoh barang di toko</p>
                    <div className="divide-y divide-black/5 rounded-lg border border-black/10">
                      {hasil.map((m) => (
                        <div key={m.nama} className="flex items-center gap-3 px-3 py-2 text-14">
                          <span className="min-w-0 flex-1">{m.nama}</span>
                          <span className="shrink-0 font-mono text-12 text-black/45">J {m.jogja} · S {m.solo} · Smg {m.semarang}</span>
                          <span className="hidden shrink-0 tabular-nums sm:inline">{m.min ? rp(m.min) : "–"}</span>
                        </div>
                      ))}
                    </div>
                    <p className="mt-1.5 text-12 text-black/45">Stok dari Accurate. Daftar lengkap di Katalog toko.</p>
                  </div>
                );
              })()}
              {cekList.length ? (
                <div className="mt-6">
                  <div className="mb-2 flex items-baseline justify-between"><p className="text-18 font-semibold">Lanjut kalau kamu bisa</p><p className="text-14 tabular-nums text-black/50">{ok} dari {cekList.length}</p></div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-black/10"><div className="h-full bg-green-600 transition-[width]" style={{ width: `${(ok / cekList.length) * 100}%` }} /></div>
                  <div className="mt-3 flex flex-col gap-2">
                    {cekList.map((c, i) => {
                      const key = `${aktif.id}:${i}`;
                      return (
                        <label key={key} className="flex cursor-pointer items-start gap-3 rounded-lg border border-black/10 px-3 py-2.5 text-14 hover:border-black/30">
                          <input type="checkbox" checked={!!cek[key]} onChange={(e) => {
                            const on = e.target.checked;
                            ubahCek((x) => ({ ...x, [key]: on }));
                            // semua dicentang → topik otomatis Selesai
                            if (on && cekList.every((_, j) => j === i || cek[`${aktif.id}:${j}`])) ubahP((x) => ({ ...x, [aktif.id]: "selesai" }));
                          }} className="mt-0.5 h-4 w-4 accent-black" />
                          <span className={cek[key] ? "text-black/45 line-through" : ""}>{c}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : null}
              {aktif.sub?.length ? (
                <div className="mt-6">
                  <p className="mb-2 text-18 font-semibold">Topik di bagian ini</p>
                  <div className="flex flex-col gap-2">{aktif.sub.map((st) => <Kotak key={st.id} topik={st} status={p[st.id]} onClick={() => setAktif(st)} />)}</div>
                </div>
              ) : null}
              <p className="mt-8 text-12 text-black/40">Materi draft, dicek Store Lead. Ada yang salah atau kurang? Kabari lewat menu Lapor.</p>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

"use client";
import { useEffect, useMemo, useState } from "react";
import { AlertCircle, ArrowLeft, ArrowRight, Bookmark, Boxes, Check, GitBranch, Home, LogOut, Map as MapIcon, Search, Sparkles, X } from "lucide-react";
import { logoutAction } from "@/server/actions/auth";
import { avatarColor } from "@/lib/avatar-color";
import { MATERI_PRODUK, MATERI_SOP, ROADMAP, SDM_ROLES, WORKFLOW, type SdmRole, type Topik, type Workflow } from "@/lib/sdm";
import type { KategoriToko } from "@/server/sdm-katalog";

type Status = "selesai" | "belajar" | "lewati";
const STATUS: { key: Status; label: string }[] = [
  { key: "belajar", label: "Sedang dipelajari" },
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
const gayaStatus = (s?: Status) =>
  s === "selesai" ? "bg-[#d1d5db] line-through decoration-2" : s === "lewati" ? "opacity-50 line-through" : s === "belajar" ? "border-dashed" : "";

function Kotak({ topik, utama, status, onClick }: { topik: Topik; utama?: boolean; status?: Status; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`relative w-full rounded-md border-2 border-black px-3 py-2 text-left text-14 font-medium text-black transition-colors hover:brightness-95 ${utama ? "bg-[#ffe599]" : "bg-[#fdf0d5]"} ${gayaStatus(status)}`}>
      {topik.judul}
      {status === "selesai" && <Check className="absolute -right-2 -top-2 h-5 w-5 rounded-full bg-green-600 p-0.5 text-white" />}
      {status === "belajar" && <span className="absolute -right-1.5 -top-1.5 h-3 w-3 rounded-full bg-amber-500" />}
    </button>
  );
}

function Peta({ bagian, p, buka }: { bagian: Topik[]; p: Record<string, Status>; buka: (t: Topik) => void }) {
  return (
    <div className="relative mx-auto max-w-4xl py-4">
      {bagian.map((b, i) => {
        const sub = b.sub ?? [];
        const sisi = (list: Topik[], arah: "kiri" | "kanan") => (
          <div className="flex flex-col justify-center gap-2">
            {list.map((s) => (
              <div key={s.id} className="relative">
                <span className={`absolute top-1/2 hidden w-10 border-t-2 border-dashed md:block ${arah === "kiri" ? "-right-10" : "-left-10"}`} style={{ borderColor: BIRU }} />
                <Kotak topik={s} status={p[s.id]} onClick={() => buka(s)} />
              </div>
            ))}
          </div>
        );
        return (
          <div key={b.id} className="relative grid grid-cols-1 gap-3 py-5 md:grid-cols-[1fr_224px_1fr] md:gap-10">
            {bagian.length > 1 && <span className="absolute left-1/2 hidden w-[3px] -translate-x-1/2 md:block" style={{ background: BIRU, top: i ? 0 : "50%", bottom: i === bagian.length - 1 ? "50%" : 0 }} />}
            <div className="order-2 md:order-1">{sisi(sub.filter((_, k) => k % 2 === 0), "kiri")}</div>
            <div className="relative order-1 flex items-center md:order-2"><Kotak topik={b} utama status={p[b.id]} onClick={() => buka(b)} /></div>
            <div className="order-3">{sisi(sub.filter((_, k) => k % 2 === 1), "kanan")}</div>
          </div>
        );
      })}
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

type Kategori = "semua" | "role" | "produk" | "sop" | "Tirtonic Hub" | "Tirtonic POS" | "tirtonic.com" | "katalog";
type Lihat = { k: "index" } | { k: "role"; id: SdmRole } | { k: "materi"; id: string } | { k: "wf"; id: string } | { k: "katalog"; id: string };

export function SdmClient({ userId, awal, katalog, user }: { userId: string; awal: SdmRole; katalog: KategoriToko[]; user: { fullName: string; email: string } }) {
  const [menu, setMenu] = useState(false);
  const [p, ubahP] = useSimpan<Record<string, Status>>(`sdm:${userId}`, {});
  const [tanda, ubahTanda] = useSimpan<string[]>(`sdm-tanda:${userId}`, []);
  const [kat, setKat] = useState<Kategori>("semua");
  const [q, setQ] = useState("");
  const [lihat, setLihat] = useState<Lihat>({ k: "index" });
  const [aktif, setAktif] = useState<Topik | null>(null);
  const [cari, setCari] = useState("");

  const materi = useMemo(() => [...MATERI_PRODUK, ...MATERI_SOP], []);
  const progres = (ts: Topik[]) => { const ids = idTopik(ts); return { n: ids.filter((id) => p[id] === "selesai" || p[id] === "lewati").length, dari: ids.length }; };
  const saya = progres(ROADMAP[awal].bagian);

  // Kartu index, tiap kartu punya kategori.
  type Kartu = { id: string; judul: string; ket?: string; kat: Kategori; buka: Lihat };
  const kartu: Kartu[] = [
    ...SDM_ROLES.map((r) => { const g = progres(ROADMAP[r.key].bagian); return { id: `role:${r.key}`, judul: r.label, ket: `${g.n}/${g.dari}`, kat: "role" as const, buka: { k: "role", id: r.key } as Lihat }; }),
    ...MATERI_PRODUK.map((m) => ({ id: `m:${m.id}`, judul: m.judul, kat: "produk" as const, buka: { k: "materi", id: m.id } as Lihat })),
    ...MATERI_SOP.map((m) => ({ id: `m:${m.id}`, judul: m.judul, kat: "sop" as const, buka: { k: "materi", id: m.id } as Lihat })),
    ...WORKFLOW.map((w) => ({ id: `wf:${w.id}`, judul: w.judul, ket: w.sistem, kat: w.sistem as Kategori, buka: { k: "wf", id: w.id } as Lihat })),
    ...katalog.map((c) => ({ id: `kt:${c.key}`, judul: c.label, ket: `${c.model.length} model`, kat: "katalog" as const, buka: { k: "katalog", id: c.key } as Lihat })),
  ];
  const cocok = (x: Kartu) => (kat === "semua" || x.kat === kat) && (!q || x.judul.toLowerCase().includes(q.toLowerCase()));
  const KAT: { key: Kategori; label: string }[] = [
    { key: "semua", label: "Semua" }, { key: "role", label: "Roadmap per role" }, { key: "produk", label: "Materi produk" }, { key: "sop", label: "SOP kerja" },
    { key: "Tirtonic Hub", label: "Workflow Hub" }, { key: "Tirtonic POS", label: "Workflow POS" }, { key: "tirtonic.com", label: "Workflow tirtonic.com" }, { key: "katalog", label: "Katalog toko" },
  ];
  const BAGIAN: { judul: string; kats: Kategori[] }[] = [
    { judul: "Roadmap per role", kats: ["role"] }, { judul: "Materi produk", kats: ["produk"] }, { judul: "SOP kerja", kats: ["sop"] },
    { judul: "Workflow sistem", kats: ["Tirtonic Hub", "Tirtonic POS", "tirtonic.com"] }, { judul: "Katalog toko", kats: ["katalog"] },
  ];

  const kembali = () => { setLihat({ k: "index" }); setCari(""); };
  const nav = (ikon: React.ReactNode, label: string, on: boolean, f: () => void) => (
    <button onClick={f} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-16 transition-colors ${on ? "bg-white/10 text-white" : "text-white/70 hover:text-white"}`}>{ikon}{label}</button>
  );
  const keKat = (k: Kategori) => { setKat(k); setLihat({ k: "index" }); };

  let isi: React.ReactNode;
  if (lihat.k === "index") {
    isi = (
      <div className="grid min-h-full md:grid-cols-[260px_1fr]">
        <aside className="border-b border-black/10 p-4 md:border-b-0 md:border-r md:p-6">
          {KAT.map((c) => (
            <button key={c.key} onClick={() => setKat(c.key)} className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-16 ${kat === c.key ? "bg-black/[0.06] font-medium text-black" : "text-black/70 hover:text-black"}`}>
              {c.label}<span className="font-mono text-14 text-black/40">{c.key === "semua" ? kartu.length : kartu.filter((x) => x.kat === c.key).length}</span>
            </button>
          ))}
        </aside>
        <div>
          <div className="flex flex-col gap-4 border-b border-black/10 p-6 md:flex-row md:items-end md:justify-between md:p-10">
            <div>
              <h1 className="text-[36px] font-bold leading-tight tracking-tight text-black md:text-[48px]">Roadmap Tirtonic</h1>
              <p className="mt-1 text-18 text-black/55">Peta belajar langkah demi langkah untuk setiap role & sistem</p>
            </div>
            <label className="flex w-full items-center gap-2 rounded-lg border border-black/15 px-3 py-2.5 md:w-80">
              <Search className="h-4 w-4 text-black/40" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari roadmap" className="w-full bg-transparent text-16 text-black outline-none placeholder:text-black/40" />
            </label>
          </div>
          <div className="space-y-8 p-6 md:p-10">
            {BAGIAN.map((b, bi) => {
              const list = kartu.filter((x) => b.kats.includes(x.kat) && cocok(x));
              if (!list.length) return null;
              return (
                <section key={b.judul}>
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
                  {bi === 0 && (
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
      isi = <>{kepala(rm.judul, rm.ringkas, bar(progres(rm.bagian)))}<div className="p-4 md:p-8"><Peta bagian={rm.bagian} p={p} buka={setAktif} /></div></>;
    } else if (lihat.k === "materi") {
      const m = materi.find((x) => x.id === lihat.id)!;
      isi = <>{kepala(m.judul, m.isi[0] ?? "", bar(progres([m])))}<div className="p-4 md:p-8"><Peta bagian={[m]} p={p} buka={setAktif} /></div></>;
    } else if (lihat.k === "wf") {
      const w = WORKFLOW.find((x) => x.id === lihat.id)!;
      isi = <>{kepala(w.judul, `${w.sistem} · ${w.ringkas}`)}<div className="p-4 md:p-8"><FlowWorkflow w={w} peran={awal === "semua" ? null : awal} /></div></>;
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
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-white text-16 font-black text-[#111827]">S+</span>
          <span className="text-16 font-semibold text-white md:hidden">SDM++</span>
        </div>
        <nav className="flex gap-1 overflow-x-auto md:flex-col">
          {nav(<MapIcon className="h-5 w-5" />, "Roadmap", lihat.k === "index" && !["Tirtonic Hub", "Tirtonic POS", "tirtonic.com", "katalog"].includes(kat) || lihat.k === "role" || lihat.k === "materi", () => keKat("semua"))}
          {nav(<GitBranch className="h-5 w-5" />, "Workflow", lihat.k === "wf" || (lihat.k === "index" && ["Tirtonic Hub", "Tirtonic POS", "tirtonic.com"].includes(kat)), () => keKat("Tirtonic Hub"))}
          {nav(<Boxes className="h-5 w-5" />, "Katalog toko", lihat.k === "katalog" || (lihat.k === "index" && kat === "katalog"), () => keKat("katalog"))}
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

      {aktif && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={() => setAktif(null)}>
          <div className="h-full w-full max-w-lg overflow-y-auto bg-white p-6 text-black shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-start justify-between gap-4">
              <h2 className="text-24 font-semibold leading-tight">{aktif.judul}</h2>
              <button onClick={() => setAktif(null)} aria-label="Tutup" className="rounded-md p-1 hover:bg-gray-100"><X className="h-5 w-5" /></button>
            </div>
            <div className="mb-5 flex flex-wrap gap-2">
              {STATUS.map((s) => (
                <button key={s.key} onClick={() => ubahP((x) => { const n = { ...x }; if (n[aktif.id] === s.key) delete n[aktif.id]; else n[aktif.id] = s.key; return n; })} className={`rounded-md border px-3 py-1.5 text-14 ${p[aktif.id] === s.key ? "border-black bg-black text-white" : "border-black/20"}`}>{s.label}</button>
              ))}
            </div>
            <ul className="list-disc space-y-2 pl-5 text-16 leading-relaxed">{aktif.isi.map((x) => <li key={x}>{x}</li>)}</ul>
            {aktif.sub?.length ? (
              <div className="mt-6">
                <p className="mb-2 text-14 font-medium text-black/60">Topik di bagian ini</p>
                <div className="flex flex-col gap-2">{aktif.sub.map((s) => <Kotak key={s.id} topik={s} status={p[s.id]} onClick={() => setAktif(s)} />)}</div>
              </div>
            ) : null}
            <p className="mt-8 text-12 text-black/40">Draft v1. Ada yang salah atau kurang? Kabari lewat menu Lapor.</p>
          </div>
        </div>
      )}
    </div>
  );
}

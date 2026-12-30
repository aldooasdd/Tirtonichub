"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import { ROADMAP, SDM_ROLES, WORKFLOW, type SdmRole, type Sistem, type Topik, type Workflow } from "@/lib/sdm";

type Status = "selesai" | "belajar" | "lewati";
const STATUS: { key: Status; label: string }[] = [
  { key: "belajar", label: "Sedang dipelajari" },
  { key: "selesai", label: "Selesai" },
  { key: "lewati", label: "Lewati" },
];
const BIRU = "#2b78e4";

// ponytail: progres disimpan di perangkat (localStorage per user); pindah ke DB saat ada kuis & laporan progres tim.
function useProgres(userId: string) {
  const kunci = `sdm:${userId}`;
  const [p, setP] = useState<Record<string, Status>>({});
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- baca localStorage setelah hydrate
    try { setP(JSON.parse(localStorage.getItem(kunci) ?? "{}")); } catch { /* kosong */ }
  }, [kunci]);
  const ubah = (id: string, s: Status | null) =>
    setP((x) => {
      const n = { ...x };
      if (s) n[id] = s; else delete n[id];
      localStorage.setItem(kunci, JSON.stringify(n));
      return n;
    });
  return [p, ubah] as const;
}

const gayaStatus = (s?: Status) =>
  s === "selesai" ? "bg-[#d1d5db] line-through decoration-2" : s === "lewati" ? "opacity-50 line-through" : s === "belajar" ? "border-dashed" : "";

function Kotak({ topik, utama, status, onClick }: { topik: Topik; utama?: boolean; status?: Status; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`relative w-full rounded-md border-2 border-black px-3 py-2 text-left text-14 font-medium text-black transition-colors hover:brightness-95 ${utama ? "bg-[#ffe599]" : "bg-[#fdf0d5]"} ${gayaStatus(status)}`}
    >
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
        const kiri = sub.filter((_, k) => k % 2 === 0), kanan = sub.filter((_, k) => k % 2 === 1);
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
            <span className="absolute inset-y-0 left-1/2 hidden w-[3px] -translate-x-1/2 md:block" style={{ background: BIRU, top: i ? 0 : "50%" , bottom: i === bagian.length - 1 ? "50%" : 0 }} />
            <div className="order-2 md:order-1">{sisi(kiri, "kiri")}</div>
            <div className="relative order-1 flex items-center md:order-2"><Kotak topik={b} utama status={p[b.id]} onClick={() => buka(b)} /></div>
            <div className="order-3">{sisi(kanan, "kanan")}</div>
          </div>
        );
      })}
    </div>
  );
}

function Laci({ judul, children, onClose }: { judul: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
      <div className="h-full w-full max-w-lg overflow-y-auto bg-white p-6 text-black shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-24 font-semibold leading-tight">{judul}</h2>
          <button onClick={onClose} aria-label="Tutup" className="rounded-md p-1 hover:bg-gray-100"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function FlowWorkflow({ w, peran }: { w: Workflow; peran: SdmRole }) {
  const label = (k: SdmRole) => SDM_ROLES.find((r) => r.key === k)?.label ?? k;
  return (
    <div className="mx-auto max-w-xl py-4">
      <div className="rounded-md border-2 border-black bg-[#ffe599] px-4 py-3 text-center text-black">
        <p className="text-12 text-black/60">{w.sistem}</p>
        <p className="font-semibold">{w.judul}</p>
      </div>
      {w.langkah.map((l, i) => {
        const aku = peran === "semua" || l.siapa.includes(peran) || l.siapa.includes("semua");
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

export function SdmClient({ userId, awal }: { userId: string; awal: SdmRole }) {
  const [tab, setTab] = useState<"roadmap" | "workflow">("roadmap");
  const [peran, setPeran] = useState<SdmRole>(awal);
  const [p, ubah] = useProgres(userId);
  const [aktif, setAktif] = useState<Topik | null>(null);
  const [sistem, setSistem] = useState<Sistem | "Semua">("Semua");
  const [wf, setWf] = useState<string | null>(null);

  const rm = ROADMAP[peran];
  const semuaId = useMemo(() => rm.bagian.flatMap((b) => [b.id, ...(b.sub ?? []).map((s) => s.id)]), [rm]);
  const selesai = semuaId.filter((id) => p[id] === "selesai" || p[id] === "lewati").length;
  const daftarWf = WORKFLOW.filter((w) => (sistem === "Semua" || w.sistem === sistem) && (peran === "semua" || w.langkah.some((l) => l.siapa.includes(peran) || l.siapa.includes("semua"))));
  const pilihWf = daftarWf.find((w) => w.id === wf) ?? daftarWf[0];

  const chip = (key: string, on: boolean, children: React.ReactNode, onClick: () => void) => (
    <button key={key} onClick={onClick} className={`rounded-md border px-3 py-1.5 text-14 transition-colors ${on ? "border-black bg-black text-white" : "border-black/15 bg-white text-black hover:border-black/40"}`}>{children}</button>
  );

  return (
    <div className="min-h-full rounded-lg bg-white p-4 text-black md:p-8">
      <div className="mx-auto max-w-4xl text-center">
        <h1 className="text-32 font-bold tracking-tight md:text-[40px]">SDM++</h1>
        <p className="mt-1 text-black/60">Peta belajar per role & cara kerja semua sistem Tirtonic</p>
        <div className="mt-5 inline-flex rounded-lg border border-black/15 p-1">
          {(["roadmap", "workflow"] as const).map((k) => (
            <button key={k} onClick={() => setTab(k)} className={`rounded-md px-4 py-1.5 text-14 font-medium ${tab === k ? "bg-black text-white" : "text-black/70"}`}>{k === "roadmap" ? "Roadmap materi" : "Workflow sistem"}</button>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {SDM_ROLES.map((r) => chip(r.key, peran === r.key, r.label, () => { setPeran(r.key); setWf(null); }))}
        </div>
      </div>

      {tab === "roadmap" ? (
        <>
          <div className="mx-auto mt-6 max-w-4xl rounded-lg border border-black/15 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-semibold">{rm.judul}</p>
              <p className="text-14 tabular-nums text-black/60">{selesai} dari {semuaId.length} selesai</p>
            </div>
            <p className="text-14 text-black/60">{rm.ringkas}</p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-black/10"><div className="h-full bg-green-600 transition-[width]" style={{ width: `${(selesai / Math.max(1, semuaId.length)) * 100}%` }} /></div>
          </div>
          <Peta bagian={rm.bagian} p={p} buka={setAktif} />
        </>
      ) : (
        <div className="mx-auto mt-6 max-w-5xl">
          <div className="mb-4 flex flex-wrap justify-center gap-2">
            {(["Semua", "Tirtonic Hub", "Tirtonic POS", "tirtonic.com"] as const).map((s) => chip(s, sistem === s, s, () => { setSistem(s); setWf(null); }))}
          </div>
          {daftarWf.length ? (
            <div className="grid gap-6 md:grid-cols-[260px_1fr]">
              <div className="flex flex-col gap-2">
                {daftarWf.map((w) => (
                  <button key={w.id} onClick={() => setWf(w.id)} className={`rounded-md border-2 px-3 py-2 text-left text-14 ${pilihWf?.id === w.id ? "border-black bg-[#ffe599]" : "border-black/15 hover:border-black/40"}`}>
                    <span className="block font-medium">{w.judul}</span>
                    <span className="block text-12 text-black/60">{w.sistem} · {w.ringkas}</span>
                  </button>
                ))}
              </div>
              {pilihWf && <FlowWorkflow w={pilihWf} peran={peran} />}
            </div>
          ) : <p className="text-center text-black/60">Belum ada workflow untuk role ini di sistem ini.</p>}
        </div>
      )}

      {aktif && (
        <Laci judul={aktif.judul} onClose={() => setAktif(null)}>
          <div className="mb-5 flex flex-wrap gap-2">
            {STATUS.map((s) => (
              <button key={s.key} onClick={() => ubah(aktif.id, p[aktif.id] === s.key ? null : s.key)} className={`rounded-md border px-3 py-1.5 text-14 ${p[aktif.id] === s.key ? "border-black bg-black text-white" : "border-black/20"}`}>{s.label}</button>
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
        </Laci>
      )}
    </div>
  );
}

"use client";

import { useMemo, useState, useTransition } from "react";
import { aturProdukAfiliasi, bayarAfiliator, putuskanAfiliator } from "@/server/actions/afiliasi";

export type PendaftarRow = { id: string; nama: string; alamat: string; waNumber: string; bank: string; noRekening: string; status: string; createdAt: string };
export type ProdukRow = { key: string; nama: string; merek: string | null; gambar: string | null; diWeb: boolean; buka: boolean; diskon: number };

export function Pendaftar({ rows }: { rows: PendaftarRow[] }) {
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const putus = (id: string, setuju: boolean) => start(async () => setMsg((await putuskanAfiliator(id, setuju)).message));
  if (!rows.length) return <p className="text-14 text-muted-foreground">Belum ada pendaftar.</p>;
  return (
    <div className="space-y-2">
      {msg && <p className="text-14">{msg}</p>}
      <div className="divide-y rounded-lg border">
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 p-3 text-14">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{r.nama} · <span className="font-normal">{r.waNumber}</span></p>
              <p className="text-12 text-muted-foreground">{r.alamat}</p>
              <p className="text-12 text-muted-foreground">{r.bank} {r.noRekening} · daftar {r.createdAt}</p>
            </div>
            {r.status === "PENDING" ? (
              <div className="flex gap-2">
                <button disabled={pending} onClick={() => putus(r.id, true)} className="h-8 rounded-md bg-primary px-3 text-12 font-semibold text-primary-foreground">Setujui</button>
                <button disabled={pending} onClick={() => putus(r.id, false)} className="h-8 rounded-md border px-3 text-12 font-semibold">Tolak</button>
              </div>
            ) : (
              <span className={`rounded-full px-2 py-0.5 text-12 font-semibold ${r.status === "AKTIF" ? "bg-success/15" : "bg-destructive/15"}`}>{r.status === "AKTIF" ? "Aktif" : "Ditolak"}</span>
            )}
            {r.status === "AKTIF" && (
              <button disabled={pending} onClick={() => confirm(`Nonaktifkan ${r.nama}?`) && putus(r.id, false)} className="text-12 underline">Nonaktifkan</button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Pilih produk (centang / pilih semua) → buka untuk affiliator + diskon khusus %, atau tutup. */
export function ProdukAfiliasiAdmin({ rows }: { rows: ProdukRow[] }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"semua" | "buka" | "tutup">("semua");
  const [pilih, setPilih] = useState<Set<string>>(new Set());
  const [diskon, setDiskon] = useState("10");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();

  const tampil = useMemo(() => {
    const k = q.trim().toLowerCase();
    return rows.filter((r) => (filter === "semua" || (filter === "buka") === r.buka) && (!k || `${r.nama} ${r.merek ?? ""}`.toLowerCase().includes(k)));
  }, [rows, q, filter]);
  const semua = tampil.length > 0 && tampil.every((r) => pilih.has(r.key));
  const toggle = (k: string) => setPilih((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const jalan = (aksi: Parameters<typeof aturProdukAfiliasi>[1]) =>
    start(async () => {
      const r = await aturProdukAfiliasi([...pilih], aksi);
      setMsg(r.message);
      if (r.ok) setPilih(new Set());
    });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input className="h-9 min-w-48 flex-1 rounded-md border px-3 text-14" placeholder="Cari produk / merek…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="h-9 rounded-md border px-2 text-14" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
          <option value="semua">Semua produk</option>
          <option value="buka">Dibuka untuk affiliator</option>
          <option value="tutup">Belum dibuka</option>
        </select>
      </div>
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-md border bg-background p-2 text-14">
        <span className="font-semibold">{pilih.size} dipilih</span>
        <label className="ml-auto flex items-center gap-1">Diskon
          <input type="number" min={0} max={90} className="h-8 w-16 rounded-md border px-2" value={diskon} onChange={(e) => setDiskon(e.target.value)} />%
        </label>
        <button disabled={pending || !pilih.size} onClick={() => jalan({ buka: true, diskon: Math.floor(Number(diskon) || 0) })} className="h-8 rounded-md bg-primary px-3 text-12 font-semibold text-primary-foreground disabled:opacity-50">Buka + terapkan diskon</button>
        <button disabled={pending || !pilih.size} onClick={() => jalan({ buka: false })} className="h-8 rounded-md border px-3 text-12 font-semibold disabled:opacity-50">Tutup</button>
      </div>
      {msg && <p className="text-14">{msg}</p>}
      <div className="divide-y rounded-lg border">
        <label className="flex items-center gap-3 bg-muted/50 p-2 text-14 font-semibold">
          <input type="checkbox" checked={semua} onChange={() => setPilih(semua ? new Set() : new Set([...pilih, ...tampil.map((r) => r.key)]))} />
          Pilih semua ({tampil.length})
        </label>
        {tampil.map((r) => (
          <label key={r.key} className="flex cursor-pointer items-center gap-3 p-2 text-14">
            <input type="checkbox" checked={pilih.has(r.key)} onChange={() => toggle(r.key)} />
            {r.gambar ? <img src={r.gambar} alt="" className="size-10 rounded object-cover" /> : <div className="size-10 rounded bg-muted" />}
            <div className="min-w-0 flex-1">
              <p className="truncate">{r.nama}</p>
              <p className="text-12 text-muted-foreground">{r.merek ?? "-"}{!r.diWeb && " · belum di tirtonic.com (tak bisa dipesan)"}</p>
            </div>
            {r.buka ? <span className="rounded-full bg-success/15 px-2 py-0.5 text-12 font-semibold">Dibuka · diskon {r.diskon}%</span> : <span className="text-12 text-muted-foreground">Belum dibuka</span>}
          </label>
        ))}
      </div>
    </div>
  );
}

export type TagihanRow = { id: string; nama: string; rekening: string; siap: number; jumlah: number; dibayar: number };

/** Keuntungan affiliator yang siap ditransfer (pesanan selesai, belum dibayar). */
export function Tagihan({ rows }: { rows: TagihanRow[] }) {
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const rp = (n: number) => "Rp" + n.toLocaleString("id-ID");
  if (!rows.length) return null;
  return (
    <div className="space-y-2">
      <h2 className="font-semibold">Payout affiliator</h2>
      {msg && <p className="text-14">{msg}</p>}
      <div className="divide-y rounded-lg border">
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 p-3 text-14">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{r.nama}</p>
              <p className="text-12 text-muted-foreground">{r.rekening} · sudah ditransfer {rp(r.dibayar)}</p>
            </div>
            <span className="tabular-nums">Siap ditransfer <b>{rp(r.siap)}</b> ({r.jumlah} pesanan)</span>
            <button
              disabled={pending || !r.siap}
              onClick={() => confirm(`Sudah transfer ${rp(r.siap)} ke ${r.nama} (${r.rekening})?`) && start(async () => setMsg((await bayarAfiliator(r.id)).message))}
              className="h-8 rounded-md bg-primary px-3 text-12 font-semibold text-primary-foreground disabled:opacity-40"
            >
              Tandai sudah ditransfer
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

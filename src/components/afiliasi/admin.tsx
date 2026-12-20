"use client";

import { useMemo, useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { aturProdukAfiliasi, putuskanAfiliator, putuskanWithdraw } from "@/server/actions/afiliasi";
import { SubmitButton } from "@/components/ui/submit-button";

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
                <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => putus(r.id, true)} className="h-8 rounded-md bg-primary px-3 text-12 font-semibold text-primary-foreground">Setujui</SubmitButton>
                <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => putus(r.id, false)} className="h-8 rounded-md border px-3 text-12 font-semibold">Tolak</SubmitButton>
              </div>
            ) : (
              <span className={`rounded-full px-2 py-0.5 text-12 font-semibold ${r.status === "AKTIF" ? "bg-success/15" : "bg-destructive/15"}`}>{r.status === "AKTIF" ? "Aktif" : "Ditolak"}</span>
            )}
            {r.status === "AKTIF" && (
              <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => confirm(`Nonaktifkan ${r.nama}?`) && putus(r.id, false)} className="text-12 underline">Nonaktifkan</SubmitButton>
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
  const hapusSatu = (r: ProdukRow) =>
    confirm(`Hapus "${r.nama}" dari afiliasi? Affiliator tidak bisa melihat/memesan produk ini lagi.`) &&
    start(async () => setMsg((await aturProdukAfiliasi([r.key], { buka: false })).message));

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
        <SubmitButton polos loading={!!pending} disabled={pending || !pilih.size} onClick={() => jalan({ buka: true, diskon: Math.floor(Number(diskon) || 0) })} className="h-8 rounded-md bg-primary px-3 text-12 font-semibold text-primary-foreground disabled:opacity-50">Buka + terapkan diskon</SubmitButton>
        <SubmitButton polos loading={!!pending} disabled={pending || !pilih.size} onClick={() => confirm(`Hapus ${pilih.size} produk dari afiliasi?`) && jalan({ buka: false })} className="h-8 rounded-md border border-destructive px-3 text-12 font-semibold text-destructive disabled:opacity-50">Hapus dari afiliasi</SubmitButton>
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
            {r.buka ? (
              <>
                <span className="rounded-full bg-success/15 px-2 py-0.5 text-12 font-semibold">Dibuka · diskon {r.diskon}%</span>
                <SubmitButton polos loading={!!pending} type="button" disabled={pending} onClick={(e) => { e.preventDefault(); hapusSatu(r); }} title="Hapus dari afiliasi" className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
                  <Trash2 className="size-4" />
                </SubmitButton>
              </>
            ) : <span className="text-12 text-muted-foreground">Belum dibuka</span>}
          </label>
        ))}
      </div>
    </div>
  );
}

export type WithdrawRow = { id: string; nama: string; wa: string; rekening: string; jumlah: number; status: string; catatan: string | null; tanggal: string; diputus: string | null };

/** Pengajuan withdraw affiliator: transfer manual lalu "Sudah transfer" (WA ke affiliator) atau Tolak (saldo kembali). */
export function Withdraw({ rows }: { rows: WithdrawRow[] }) {
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const rp = (n: number) => "Rp" + n.toLocaleString("id-ID");
  if (!rows.length) return <p className="text-14 text-muted-foreground">Belum ada pengajuan withdraw.</p>;
  const sudah = (r: WithdrawRow) => confirm(`Sudah transfer ${rp(r.jumlah)} ke ${r.nama} (${r.rekening})?`) && start(async () => setMsg((await putuskanWithdraw(r.id, true)).message));
  const tolak = (r: WithdrawRow) => {
    const alasan = prompt(`Alasan tolak withdraw ${r.nama}?`);
    if (alasan !== null) start(async () => setMsg((await putuskanWithdraw(r.id, false, alasan)).message));
  };
  return (
    <div className="space-y-2">
      {msg && <p className="text-14">{msg}</p>}
      <div className="divide-y rounded-lg border">
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 p-3 text-14">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{r.nama} · <span className="font-normal">{r.wa}</span></p>
              <p className="text-12 text-muted-foreground">{r.rekening} · diajukan {r.tanggal}{r.diputus ? ` · diproses ${r.diputus}` : ""}{r.catatan ? ` · ${r.catatan}` : ""}</p>
            </div>
            <span className="text-16 font-bold tabular-nums">{rp(r.jumlah)}</span>
            {r.status === "MENUNGGU" ? (
              <div className="flex gap-2">
                <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => sudah(r)} className="h-8 rounded-md bg-primary px-3 text-12 font-semibold text-primary-foreground">Sudah transfer</SubmitButton>
                <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => tolak(r)} className="h-8 rounded-md border px-3 text-12 font-semibold">Tolak</SubmitButton>
              </div>
            ) : (
              <span className={`rounded-full px-2 py-0.5 text-12 font-semibold ${r.status === "DITRANSFER" ? "bg-success/15" : "bg-destructive/15"}`}>{r.status === "DITRANSFER" ? "Ditransfer" : "Ditolak"}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

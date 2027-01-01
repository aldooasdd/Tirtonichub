"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { asBatal, asBuat, asCariNota, asCek, asSelesai } from "@/server/actions/after-sales";

export type AsRow = {
  id: string; jenis: string; status: string; notaNo: string; platform: string; cabang: string; nama: string; phone: string; total: number;
  alasan: string; rekening: string; fotoKeys: string[]; notaKey: string; videoKey: string; catatan: string; nilai: number | null; link: string; pesan: string; at: string;
};
export type RiwayatRow = { platform: string; sn: string; jenis: string; status: string; nama: string; nilai: number; at: string };
type Nota = Extract<Awaited<ReturnType<typeof asCariNota>>, { ok: true }>;

const JENIS: Record<string, string> = { RETUR: "Retur", CANCEL: "Cancel", CASHBACK: "Cashback" };
const STATUS: Record<string, string> = { LINK: "Menunggu form customer", DIAJUKAN: "Diajukan customer", DITERIMA: "Barang diterima POS, menunggu cek Stock Room", OK: "Lolos cek, diproses OS", DITOLAK: "Ditolak", SELESAI: "Selesai", BATAL: "Dibatalkan" };
const rp = (n: number) => "Rp " + n.toLocaleString("id-ID");
const tgl = (iso: string) => new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const file = (k: string) => `/api/file?key=${encodeURIComponent(k)}`;
const btn = "h-9 rounded-md px-3 text-13 font-medium disabled:opacity-40";
const inp = "h-9 rounded-md border bg-background px-3 text-14";

export function AfterSales({ rows, riwayat, os, stok }: { rows: AsRow[]; riwayat: RiwayatRow[]; os: boolean; stok: boolean }) {
  const [tab, setTab] = useState<"aktif" | "selesai" | "riwayat">("aktif");
  const aktif = rows.filter((r) => !["SELESAI", "BATAL", "DITOLAK"].includes(r.status));
  const selesai = rows.filter((r) => ["SELESAI", "BATAL", "DITOLAK"].includes(r.status));
  return (
    <div className="space-y-4">
      {os && <BuatLink />}
      <div className="flex gap-1 border-b">
        {([["aktif", `Diproses (${aktif.length})`], ["selesai", "Selesai"], ["riwayat", "Riwayat semua marketplace"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`-mb-px border-b-2 px-3 py-2 text-14 ${tab === k ? "border-primary font-medium" : "border-transparent text-muted-foreground"}`}>{l}</button>
        ))}
      </div>
      {tab === "riwayat" ? <Riwayat rows={riwayat} /> : (
        <div className="space-y-3">
          {(tab === "aktif" ? aktif : selesai).map((r) => <Kartu key={r.id} r={r} os={os} stok={stok} />)}
          {!(tab === "aktif" ? aktif : selesai).length && <p className="py-8 text-center text-14 text-muted-foreground">Kosong.</p>}
        </div>
      )}
    </div>
  );
}

function BuatLink() {
  const router = useRouter();
  const [no, setNo] = useState("");
  const [nota, setNota] = useState<Nota | null>(null);
  const [jenis, setJenis] = useState("RETUR");
  const [nama, setNama] = useState("");
  const [hp, setHp] = useState("");
  const [hasil, setHasil] = useState<{ pesan: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [salin, setSalin] = useState(false);
  const [pending, start] = useTransition();

  const cari = () => start(async () => {
    setHasil(null); setMsg(null);
    const r = await asCariNota(no);
    if (!r.ok) { setNota(null); return setMsg({ ok: false, text: r.message }); }
    setNota(r); setNama(r.nama); setHp(r.phone ? "0" + r.phone.replace(/^62/, "") : "");
  });
  const buat = () => nota && start(async () => {
    const r = await asBuat({ notaNo: nota.notaNo, jenis, nama, phone: hp });
    setMsg({ ok: r.ok, text: r.message });
    if (r.ok) { setHasil({ pesan: r.pesan }); setSalin(false); router.refresh(); }
  });

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <p className="font-medium">Buat link pengajuan</p>
      <form onSubmit={(e) => { e.preventDefault(); cari(); }} className="flex gap-2">
        <input value={no} onChange={(e) => setNo(e.target.value)} placeholder="No nota / pesanan (mis. TIRT-261231-3531)" className={`${inp} min-w-0 flex-1`} />
        <button disabled={pending || !no.trim()} className={`${btn} bg-primary text-primary-foreground`}>Cari</button>
      </form>
      {nota && (
        <div className="space-y-3">
          <p className="text-13 text-muted-foreground">{nota.platform} · {nota.notaNo} · {rp(nota.total)} · {nota.items.join(", ")}</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(JENIS).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setJenis(k)} className={`${btn} border ${jenis === k ? "border-primary bg-primary text-primary-foreground" : ""}`}>{l}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <input value={nama} onChange={(e) => setNama(e.target.value)} placeholder="Nama customer" className={`${inp} min-w-0 flex-1`} />
            <input value={hp} onChange={(e) => setHp(e.target.value)} placeholder="No WA customer" inputMode="tel" className={`${inp} w-44`} />
            <button onClick={buat} disabled={pending || !hp.trim()} className={`${btn} bg-primary text-primary-foreground`}>Buat link</button>
          </div>
        </div>
      )}
      {msg && <p className={`text-13 ${msg.ok ? "text-success" : "text-destructive"}`}>{msg.text}</p>}
      {hasil && (
        <div className="space-y-2">
          <textarea readOnly value={hasil.pesan} rows={7} className="w-full rounded-md border bg-muted/40 p-3 text-13" />
          <button onClick={() => { navigator.clipboard.writeText(hasil.pesan); setSalin(true); }} className={`${btn} border`}>{salin ? "Tersalin ✓" : "Salin pesan"}</button>
        </div>
      )}
    </div>
  );
}

function Kartu({ r, os, stok }: { r: AsRow; os: boolean; stok: boolean }) {
  const router = useRouter();
  const [catatan, setCatatan] = useState("");
  const [nilai, setNilai] = useState(r.jenis === "RETUR" ? "" : String(r.total || ""));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const jalan = (f: () => Promise<{ ok: boolean; message: string }>) => start(async () => { const x = await f(); setMsg({ ok: x.ok, text: x.message }); if (x.ok) router.refresh(); });
  const bisaSelesai = os && (r.status === "OK" || (r.jenis === "CASHBACK" && r.status === "DIAJUKAN"));
  const bisaCek = stok && r.status === "DITERIMA";

  return (
    <div className="space-y-2 rounded-lg border bg-card p-4 text-14">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium">{JENIS[r.jenis] ?? r.jenis} · {r.notaNo} <span className="text-13 font-normal text-muted-foreground">({r.platform} · {r.cabang})</span></p>
          <p className="text-13 text-muted-foreground">{r.nama || "-"} · {r.phone ? "0" + r.phone.replace(/^62/, "") : "-"} · {rp(r.total)} · {tgl(r.at)}</p>
        </div>
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-12">{STATUS[r.status] ?? r.status}</span>
      </div>
      {r.alasan && <p><span className="text-muted-foreground">Alasan:</span> {r.alasan}</p>}
      {r.rekening && <p><span className="text-muted-foreground">Rekening:</span> {r.rekening}</p>}
      {(r.fotoKeys.length > 0 || r.notaKey || r.videoKey) && (
        <div className="flex flex-wrap gap-2">
          {r.fotoKeys.map((k, i) => <a key={k} href={file(k)} target="_blank" rel="noopener"><img src={file(k)} alt={`Foto ${i + 1}`} className="size-20 rounded-md border object-cover" /></a>)}
          {r.notaKey && <a href={file(r.notaKey)} target="_blank" rel="noopener" className="grid size-20 place-items-center rounded-md border text-12 text-primary">Nota</a>}
          {r.videoKey && <a href={file(r.videoKey)} target="_blank" rel="noopener" className="grid size-20 place-items-center rounded-md border text-12 text-primary">Video unboxing</a>}
        </div>
      )}
      {r.catatan && <p><span className="text-muted-foreground">Catatan:</span> {r.catatan}</p>}
      {r.nilai != null && <p><span className="text-muted-foreground">Dana dikembalikan:</span> {rp(r.nilai)}</p>}

      {os && r.status === "LINK" && (
        <div className="flex flex-wrap gap-2">
          <button onClick={() => navigator.clipboard.writeText(r.pesan).then(() => setMsg({ ok: true, text: "Pesan + link tersalin." }))} className={`${btn} border`}>Salin pesan + link</button>
        </div>
      )}
      {r.status === "DIAJUKAN" && r.jenis !== "CASHBACK" && <p className="text-13 text-muted-foreground">Menunggu barang diterima sales di POS ({r.cabang}).</p>}
      {bisaCek && (
        <div className="flex flex-wrap gap-2">
          <input value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="Catatan cek (wajib kalau ditolak)" className={`${inp} min-w-0 flex-1`} />
          <button disabled={pending} onClick={() => jalan(() => asCek(r.id, true, catatan))} className={`${btn} bg-primary text-primary-foreground`}>Oke</button>
          <button disabled={pending} onClick={() => jalan(() => asCek(r.id, false, catatan))} className={`${btn} border border-destructive text-destructive`}>Tolak</button>
        </div>
      )}
      {bisaSelesai && (
        <div className="flex flex-wrap items-center gap-2">
          {r.jenis === "RETUR" ? (
            <a href={`/penjualan-online/tukar-barang?no=${encodeURIComponent(r.notaNo)}`} className={`${btn} inline-flex items-center border`}>Pilih barang tukar</a>
          ) : (
            <input value={nilai} onChange={(e) => setNilai(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="Dana dikembalikan (Rp)" className={`${inp} w-48`} />
          )}
          <input value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="Catatan (opsional)" className={`${inp} min-w-0 flex-1`} />
          <button disabled={pending} onClick={() => jalan(() => asSelesai(r.id, Number(nilai) || 0, catatan))} className={`${btn} bg-primary text-primary-foreground`}>Tandai selesai</button>
        </div>
      )}
      {os && !["SELESAI", "BATAL", "DITOLAK"].includes(r.status) && (
        <button disabled={pending} onClick={() => jalan(() => asBatal(r.id))} className="text-12 text-muted-foreground hover:text-destructive">Batalkan pengajuan</button>
      )}
      {msg && <p className={`text-13 ${msg.ok ? "text-success" : "text-destructive"}`}>{msg.text}</p>}
    </div>
  );
}

function Riwayat({ rows }: { rows: RiwayatRow[] }) {
  const [q, setQ] = useState("");
  const [pf, setPf] = useState("");
  const pfs = [...new Set(rows.map((r) => r.platform))];
  const shown = rows.filter((r) => (!pf || r.platform === pf) && (!q || `${r.sn} ${r.nama}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari no pesanan / nama" className={`${inp} min-w-0 flex-1`} />
        <select value={pf} onChange={(e) => setPf(e.target.value)} className={inp}>
          <option value="">Semua platform</option>
          {pfs.map((p) => <option key={p}>{p}</option>)}
        </select>
      </div>
      <p className="text-12 text-muted-foreground">Cancel 30 hari semua marketplace, retur Shopee 14 hari, dan pengajuan After Sales. Retur Tokopedia lihat di aplikasinya.</p>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-13">
          <thead className="bg-muted/40 text-left text-muted-foreground">
            <tr><th className="px-3 py-2">Tanggal</th><th className="px-3 py-2">Platform</th><th className="px-3 py-2">No pesanan</th><th className="px-3 py-2">Jenis</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Pembeli</th><th className="px-3 py-2 text-right">Nilai</th></tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={`${r.platform}-${r.sn}-${i}`} className="border-t">
                <td className="whitespace-nowrap px-3 py-2">{tgl(r.at)}</td><td className="px-3 py-2">{r.platform}</td><td className="px-3 py-2">{r.sn}</td>
                <td className="px-3 py-2">{r.jenis}</td><td className="px-3 py-2">{r.status}</td><td className="px-3 py-2">{r.nama || "-"}</td><td className="px-3 py-2 text-right tabular-nums">{rp(r.nilai)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="py-8 text-center text-muted-foreground">Kosong.</p>}
      </div>
    </div>
  );
}

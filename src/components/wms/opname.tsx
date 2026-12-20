"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ScanInput } from "./scan-input";
import { isEpc } from "@/lib/wms";
import { ajukanOpname, buatOpname, imporStokAccurate, lanjutkanOpname, mulaiStokHubAksi, opnameAsing, opnameHitung, opnameSet, putusOpname, type BarisOpname } from "@/server/actions/wms";
import { SubmitButton } from "@/components/ui/submit-button";

const rp = (n: number) => `${n < 0 ? "−" : n > 0 ? "+" : ""}Rp${Math.abs(n).toLocaleString("id-ID")}`;

export function OpnameBaru({ cabang }: { cabang: { id: string; label: string }[] }) {
  const router = useRouter();
  const [b, setB] = useState(cabang[0]?.id ?? "");
  const [cakupan, setCakupan] = useState<"SEMUA" | "SEBAGIAN">("SEMUA");
  const [catatan, setCatatan] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-4 text-14">
      <select value={b} onChange={(e) => setB(e.target.value)} className="h-10 rounded-md border bg-background px-2">{cabang.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
      <select value={cakupan} onChange={(e) => setCakupan(e.target.value as "SEMUA" | "SEBAGIAN")} className="h-10 rounded-md border bg-background px-2">
        <option value="SEMUA">Semua barang cabang (yang tidak ketemu = 0)</option>
        <option value="SEBAGIAN">Sebagian (hanya barang yang di-scan)</option>
      </select>
      <input value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="Catatan, mis. rak sepatu" className="h-10 min-w-40 flex-1 rounded-md border bg-background px-3" />
      <SubmitButton polos loading={!!busy} disabled={busy || !b} onClick={() => start(async () => { const r = await buatOpname(b, cakupan, catatan); setMsg(r.message); if (r.id) router.push(`/wms/opname/${r.id}`); })} className="h-10 rounded-md bg-primary px-4 font-medium text-primary-foreground disabled:opacity-50">Mulai opname</SubmitButton>
      {msg && <span>{msg}</span>}
    </div>
  );
}

type Props = { id: string; status: string; cakupan: string; rows: BarisOpname[]; asing: { epc: string; alasan: string }[]; bolehSetuju: boolean };

export function OpnameHitung(p: Props) {
  const router = useRouter();
  const [rows, setRows] = useState(p.rows);
  const [asing, setAsing] = useState(p.asing);
  const [filter, setFilter] = useState<"semua" | "selisih" | "belum">("semua");
  const [cari, setCari] = useState("");
  const [info, setInfo] = useState("");
  const [busy, start] = useTransition();
  const draft = p.status === "DRAFT";
  const pasang = (row?: BarisOpname) => row && setRows((rs) => (rs.some((r) => r.id === row.id) ? rs.map((r) => (r.id === row.id ? row : r)) : [row, ...rs]));

  const scan = (b: { sku: string }, epc?: string) =>
    start(async () => {
      try { const r = await opnameHitung(p.id, b.sku, epc); pasang(r.row); setInfo(r.info ?? (r.row ? `${r.row.nama}: ${r.row.fisik}` : "")); }
      catch (e) { setInfo(e instanceof Error ? e.message : "Gagal."); }
    });
  const tak = (code: string, error: string) => {
    if (!isEpc(code)) return;
    setAsing((a) => (a.some((x) => x.epc === code) ? a : [...a, { epc: code, alasan: error }]));
    void opnameAsing(p.id, code, error).catch(() => {});
  };
  const ketik = (row: BarisOpname, v: string) => {
    const n = Number(v);
    if (v === "" || n === row.fisik) return;
    start(async () => { const r = await opnameSet(p.id, row.id, n); pasang(r.row); if (r.info) setInfo(r.info); });
  };

  const belum = p.cakupan === "SEMUA" ? rows.filter((r) => !r.dihitung) : [];
  const efektif = (r: BarisOpname) => (p.cakupan === "SEMUA" || r.dihitung ? r.fisik - r.sistem : 0);
  const sel = rows.filter((r) => efektif(r) !== 0);
  const nilai = rows.reduce((n, r) => n + efektif(r) * r.harga, 0);
  const q = cari.toLowerCase();
  const tampil = rows
    .filter((r) => (filter === "selisih" ? efektif(r) !== 0 : filter === "belum" ? !r.dihitung : true))
    .filter((r) => !q || `${r.nama} ${r.sku}`.toLowerCase().includes(q));

  const ajukan = () => {
    if (belum.length && !confirm(`${belum.length} SKU belum dihitung dan akan dianggap 0 (hilang). Lanjut ajukan?`)) return;
    start(async () => { const r = await ajukanOpname(p.id); setInfo(r.message); router.refresh(); });
  };
  const putus = (a: "SETUJU" | "TOLAK" | "BATAL") => {
    if (a === "SETUJU" && !confirm(`Setujui? Stok ${sel.length} SKU di Shopee & Tokopedia cabang ini akan disesuaikan.`)) return;
    if (a === "BATAL" && !confirm("Batalkan opname ini?")) return;
    start(async () => { const r = await putusOpname(p.id, a); setInfo(r.message); router.refresh(); });
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 text-14 sm:grid-cols-4">
        <div className="rounded-lg border bg-card p-3"><p className="text-12 text-muted-foreground">SKU</p><p className="text-20 font-semibold">{rows.length}</p></div>
        <div className="rounded-lg border bg-card p-3"><p className="text-12 text-muted-foreground">Sudah dihitung</p><p className="text-20 font-semibold">{rows.filter((r) => r.dihitung).length}</p></div>
        <div className="rounded-lg border bg-card p-3"><p className="text-12 text-muted-foreground">SKU selisih</p><p className="text-20 font-semibold">{sel.length}</p></div>
        <div className="rounded-lg border bg-card p-3"><p className="text-12 text-muted-foreground">Nilai selisih (harga jual)</p><p className={`text-20 font-semibold ${nilai < 0 ? "text-destructive" : nilai > 0 ? "text-emerald-600" : ""}`}>{rp(nilai)}</p></div>
      </div>

      {draft && <ScanInput onBarang={scan} onTak={tak} />}
      {info && <p className="text-14 text-muted-foreground">{info}</p>}
      {asing.length > 0 && (
        <details className="rounded-md border border-warning bg-warning/10 p-3 text-14">
          <summary>{asing.length} tag tidak dihitung (tak dikenal / milik cabang lain)</summary>
          <ul className="mt-2 space-y-1 text-12">{asing.map((a) => <li key={a.epc}><code>{a.epc}</code> — {a.alasan}</li>)}</ul>
        </details>
      )}

      <div className="flex flex-wrap items-center gap-2 text-12">
        {(["semua", "selisih", "belum"] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`rounded-md border px-2 py-1 ${filter === f ? "bg-muted font-medium" : ""}`}>{f === "semua" ? "Semua" : f === "selisih" ? "Selisih" : "Belum dihitung"}</button>
        ))}
        <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Saring nama / SKU" className="h-8 min-w-40 flex-1 rounded-md border bg-background px-2" />
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-14">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2 font-normal">Barang</th><th className="p-2 text-right font-normal">Sistem</th><th className="p-2 text-right font-normal">Fisik</th><th className="p-2 text-right font-normal">Selisih</th><th className="p-2 text-right font-normal">Nilai</th></tr></thead>
          <tbody>
            {tampil.slice(0, 300).map((r) => {
              const d = efektif(r);
              return (
                <tr key={r.id} className="border-b last:border-b-0">
                  <td className="p-2">{r.nama}<span className="block text-12 text-muted-foreground">{r.sku}{!r.dihitung && " · belum dihitung"}</span></td>
                  <td className="p-2 text-right tabular-nums">{r.sistem}</td>
                  <td className="p-2 text-right">
                    {draft ? <input key={r.fisik} type="number" min={0} defaultValue={r.dihitung ? r.fisik : ""} placeholder="0" onBlur={(e) => ketik(r, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} className="h-8 w-20 rounded-md border bg-background px-2 text-right" /> : <span className="tabular-nums">{r.fisik}</span>}
                  </td>
                  <td className={`p-2 text-right font-semibold tabular-nums ${d < 0 ? "text-destructive" : d > 0 ? "text-emerald-600" : "text-muted-foreground"}`}>{d > 0 ? `+${d}` : d}</td>
                  <td className="p-2 text-right text-12 tabular-nums">{d ? rp(d * r.harga) : "-"}</td>
                </tr>
              );
            })}
            {!tampil.length && <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">Kosong. {draft ? "Scan barang untuk mulai menghitung." : ""}</td></tr>}
          </tbody>
        </table>
        {tampil.length > 300 && <p className="p-2 text-center text-12 text-muted-foreground">Menampilkan 300 dari {tampil.length}. Pakai saringan.</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        {draft && <SubmitButton polos loading={!!busy} disabled={busy || !rows.length} onClick={ajukan} className="h-10 rounded-md bg-primary px-4 text-14 font-medium text-primary-foreground disabled:opacity-50">Ajukan ke Boss/Admin</SubmitButton>}
        {p.status === "MENUNGGU" && p.bolehSetuju && (
          <>
            <SubmitButton polos loading={!!busy} disabled={busy} onClick={() => putus("SETUJU")} className="h-10 rounded-md bg-primary px-4 text-14 font-medium text-primary-foreground disabled:opacity-50">Setujui & sesuaikan stok</SubmitButton>
            <SubmitButton polos loading={!!busy} disabled={busy} onClick={() => putus("TOLAK")} className="h-10 rounded-md border px-4 text-14 disabled:opacity-50">Hitung ulang</SubmitButton>
          </>
        )}
        {(draft || p.status === "MENUNGGU") && <SubmitButton polos loading={!!busy} disabled={busy} onClick={() => putus("BATAL")} className="h-10 rounded-md border px-4 text-14 text-destructive disabled:opacity-50">Batalkan</SubmitButton>}
      </div>
    </div>
  );
}

/** Boss/Admin, sekali saat pindah dari Accurate: ekspor Barang & Jasa (Dengan saldo) → opname per cabang menunggu persetujuan. */
export function ImporStokAccurate() {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form action={(fd) => start(async () => { setMsg(await imporStokAccurate(fd)); router.refresh(); })} className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4 text-14">
      <div className="flex-1">
        <p className="font-medium">Impor stok dari Accurate</p>
        <p className="text-muted-foreground">Accurate → Barang &amp; Jasa → Ekspor ke Excel (Dengan saldo), pilih semua file. Dibuat 1 opname per cabang berisi barang yang selisih; stok baru berubah setelah disetujui. Nama yang ragu dicek di{" "}
          <Link href="/wms/opname/pasangan" className="text-primary underline">Cek Pasangan</Link>.</p>
      </div>
      <input type="file" name="file" accept=".xlsx" multiple required />
      <SubmitButton polos loading={!!pending} disabled={pending} className="h-10 rounded-md bg-primary px-4 font-medium text-primary-foreground disabled:opacity-50">Impor</SubmitButton>
      {msg && <p className={`w-full ${msg.ok ? "text-success" : "text-destructive"}`}>{msg.message}</p>}
    </form>
  );
}

/** Progres penerapan opname yang disetujui: muat ulang otomatis tiap 10 detik selama berjalan. */
export function OpnameProgres(p: { id: string; no: string; perlu: number; masuk: number; gagal: number; jalan: boolean; bolehLanjut: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const selesai = p.masuk >= p.perlu;
  useEffect(() => {
    if (!p.jalan) return;
    const t = setInterval(() => router.refresh(), 10_000);
    return () => clearInterval(t);
  }, [p.jalan, router]);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4 text-14">
      <p className="flex-1">
        Stok diterapkan <b>{p.masuk}</b> dari {p.perlu} barang{p.gagal ? <> · <span className="text-destructive">{p.gagal} gagal sinkron ke marketplace</span> (<Link href={`/wms/kartu-stok?gagal=1`} className="underline">Kartu Stok → Gagal sinkron</Link>)</> : null}
        {p.jalan ? " · sedang berjalan…" : selesai ? " · selesai" : " · terhenti"}
      </p>
      {!p.jalan && !selesai && p.bolehLanjut && (
        <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => start(async () => { setMsg((await lanjutkanOpname(p.id)).message); router.refresh(); })} className="h-10 rounded-md bg-primary px-4 font-medium text-primary-foreground disabled:opacity-50">Lanjutkan</SubmitButton>
      )}
      {msg && <span className="w-full text-muted-foreground">{msg}</span>}
    </div>
  );
}

/** Sekali: stok Hub jadi sumber stok (kasir per cabang, marketplace & web = total). */
export function MulaiStokHub() {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4 text-14">
      <p className="flex-1">Stok Hub belum aktif. Setelah aktif: kasir memakai stok cabangnya sendiri, Shopee, Tokopedia & tirtonic.com menayangkan total 3 cabang.</p>
      <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => start(async () => { setMsg((await mulaiStokHubAksi()).message); router.refresh(); })} className="h-10 rounded-md bg-primary px-4 font-medium text-primary-foreground disabled:opacity-50">Mulai stok Hub</SubmitButton>
      {msg && <span className="w-full text-muted-foreground">{msg}</span>}
    </div>
  );
}

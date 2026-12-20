"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { posSimpanEdc } from "@/server/actions/pos";
import { BANK_EDC } from "@/lib/rekening";
import { KONEKSI_EDC, metodeEdc, type Edc } from "@/lib/edc";
import { SubmitButton } from "@/components/ui/submit-button";

const baru = (): Edc => ({ bank: "BCA", alias: "", koneksi: "LAN", ip: "", manual: true, metode: ["Debit BCA", "Kredit BCA"] });
const input = "h-9 rounded-sm border bg-background px-2 text-14";

/** Pengaturan mesin EDC per cabang. Disimpan saja; belum mengirim nominal ke mesin. */
export function PosEdc({ branches }: { branches: { id: string; name: string; edc: Edc[] }[] }) {
  return (
    <section className="space-y-2">
      <h2 className="text-16 font-semibold">Mesin EDC</h2>
      <p className="text-12 text-muted-foreground">Belum tersambung — sementara kasir input manual.</p>
      <div className="grid gap-3 lg:grid-cols-2">
        {branches.map((b) => <Cabang key={b.id} {...b} />)}
      </div>
    </section>
  );
}

function Cabang({ id, name, edc }: { id: string; name: string; edc: Edc[] }) {
  const [list, setList] = useState<Edc[]>(edc);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const ubah = (i: number, x: Partial<Edc>) => setList((l) => l.map((e, j) => (j === i ? { ...e, ...x } : e)));
  const berubah = JSON.stringify(list) !== JSON.stringify(edc);

  const simpan = () =>
    start(async () => {
      const r = await posSimpanEdc(id, list);
      setMsg(r.ok ? "Tersimpan." : (r.message ?? "Gagal."));
      if (r.ok) router.refresh();
    });

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex items-center justify-between">
        <p className="font-medium">{name}</p>
        <button onClick={() => setList((l) => [...l, baru()])} className="text-14 text-primary underline">Tambah EDC</button>
      </div>
      {!list.length && <p className="text-14 text-muted-foreground">Belum ada EDC.</p>}
      {list.map((e, i) => (
        <div key={i} className="space-y-2 rounded-md border p-3 text-14">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-12 text-muted-foreground">Tipe EDC</span>
              <select value={e.bank} onChange={(v) => ubah(i, { bank: v.target.value, metode: [`Debit ${v.target.value}`, `Kredit ${v.target.value}`] })} className={input}>
                {BANK_EDC.map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-12 text-muted-foreground">Nama alias</span>
              <input value={e.alias} onChange={(v) => ubah(i, { alias: v.target.value })} placeholder={`EDC ${e.bank}`} className={input} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-12 text-muted-foreground">Jenis koneksi</span>
              <select value={e.koneksi} onChange={(v) => ubah(i, { koneksi: v.target.value as Edc["koneksi"] })} className={input}>
                {KONEKSI_EDC.map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
            {e.koneksi === "LAN" && (
              <label className="flex flex-col gap-1">
                <span className="text-12 text-muted-foreground">Alamat IP EDC</span>
                <input value={e.ip} onChange={(v) => ubah(i, { ip: v.target.value })} placeholder="192.168.1.20" inputMode="decimal" className={input} />
              </label>
            )}
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={e.manual} onChange={(v) => ubah(i, { manual: v.target.checked })} />
            Izinkan pembayaran manual kalau EDC bermasalah
          </label>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="text-12 text-muted-foreground">Metode terhubung</span>
            {metodeEdc(e.bank).map((m) => (
              <label key={m} className="flex items-center gap-1.5">
                <input type="checkbox" checked={e.metode.includes(m)} onChange={(v) => ubah(i, { metode: v.target.checked ? [...e.metode, m] : e.metode.filter((x) => x !== m) })} />
                {m}
              </label>
            ))}
          </div>
          <button onClick={() => setList((l) => l.filter((_, j) => j !== i))} className="text-12 text-destructive underline">Hapus</button>
        </div>
      ))}
      <div className="flex items-center gap-3">
        <SubmitButton polos loading={!!pending} disabled={pending || !berubah} onClick={simpan} className="h-9 rounded-sm bg-primary px-4 text-14 font-semibold text-primary-foreground disabled:opacity-50">Simpan</SubmitButton>
        {msg && <span className="text-12 text-muted-foreground">{msg}</span>}
      </div>
    </div>
  );
}

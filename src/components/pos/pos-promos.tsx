"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { hapusPromo, simpanPromo } from "@/server/actions/pos";
import { SubmitButton } from "@/components/ui/submit-button";

type Promo = { id: string; sku: string; nama: string; beli: number; pct: number };

/** Promo otomatis kasir: tiap kelipatan N barang SKU ini, 1 barang diskon P%. Dihitung ulang di server saat bayar. */
export function PosPromos({ promos }: { promos: Promo[] }) {
  const router = useRouter();
  const [f, setF] = useState({ sku: "", nama: "", beli: "3", pct: "50" });
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const inp = "h-10 rounded-md bg-muted px-3 text-14 outline-none";
  return (
    <section className="space-y-2">
      <h2 className="text-16 font-semibold">Promo otomatis kasir</h2>
      <p className="text-12 text-muted-foreground">Contoh: beli 3 bola, 1 diskon 50%. Kasir tidak perlu input — potongan muncul sendiri di keranjang.</p>
      <div className="flex flex-wrap gap-2 rounded-lg border bg-card p-3">
        <input value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} placeholder="SKU" className={`${inp} w-40`} />
        <input value={f.nama} onChange={(e) => setF({ ...f, nama: e.target.value })} placeholder="Nama promo (tampil di struk)" className={`${inp} min-w-0 flex-1`} />
        <label className="flex items-center gap-1 text-14">Tiap beli <input value={f.beli} onChange={(e) => setF({ ...f, beli: e.target.value })} inputMode="numeric" className={`${inp} w-14`} /></label>
        <label className="flex items-center gap-1 text-14">1 diskon <input value={f.pct} onChange={(e) => setF({ ...f, pct: e.target.value })} inputMode="numeric" className={`${inp} w-14`} />%</label>
        <SubmitButton polos loading={!!pending}
          disabled={pending}
          onClick={() => start(async () => {
            const r = await simpanPromo({ sku: f.sku, nama: f.nama, beli: Number(f.beli), pct: Number(f.pct) });
            setMsg(r.ok ? null : (r.message ?? "Gagal."));
            if (r.ok) { setF({ sku: "", nama: "", beli: "3", pct: "50" }); router.refresh(); }
          })}
          className="h-10 rounded-md bg-primary px-4 text-14 font-semibold text-primary-foreground disabled:opacity-40"
        >
          Tambah
        </SubmitButton>
      </div>
      {msg && <p className="text-12 text-destructive">{msg}</p>}
      {promos.map((p) => (
        <div key={p.id} className="flex items-center justify-between rounded-md border bg-card px-3 py-2 text-14">
          <span>{p.nama} · {p.sku} · tiap {p.beli}, 1 diskon {p.pct}%</span>
          <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => start(async () => { await hapusPromo(p.id); router.refresh(); })} aria-label="Hapus promo"><Trash2 className="h-4 w-4 text-muted-foreground" /></SubmitButton>
        </div>
      ))}
    </section>
  );
}

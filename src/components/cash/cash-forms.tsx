"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { openCashSession, closeCashSession } from "@/server/actions/cash";
import { fmtInt, parseInt0 } from "@/lib/money-input";
import { RupiahInput } from "@/components/ui/rupiah-input";
import { SatuMesin, type Mesin } from "@/components/aset/counter-mesin-form";
import { SubmitButton } from "@/components/ui/submit-button";

type Amounts = { cash: number; mandiri: number; bca: number; bri: number };
const empty: Amounts = { cash: 0, mandiri: 0, bca: 0, bri: 0 };
const FIELDS: { key: keyof Amounts; label: string }[] = [
  { key: "cash", label: "Cash di laci" },
  { key: "mandiri", label: "EDC Mandiri" },
  { key: "bca", label: "EDC BCA" },
  { key: "bri", label: "EDC BRI" },
];

function AmountGrid({ v, set }: { v: Amounts; set: (a: Amounts) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {FIELDS.map((f) => (
        <label key={f.key} className="space-y-1">
          <span className="block text-12 text-muted-foreground">{f.label}</span>
          <RupiahInput
            inputMode="numeric"
            value={fmtInt(v[f.key])}
            onChange={(e) => set({ ...v, [f.key]: parseInt0(e.target.value) })}
          />
        </label>
      ))}
    </div>
  );
}

/** Buka kasir bertahap (popup, tak bisa ditutup): saldo dulu → foto counter tiap mesin senar → saldo disimpan.
 *  HP: popup layar penuh. Server tetap tolak buka saldo sebelum semua counter tersimpan. */
export function CashOpenForm({ mesin = [] }: { mesin?: Mesin[] }) {
  const router = useRouter();
  const [v, setV] = useState<Amounts>(empty);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const total = mesin.length + 1;
  async function submit() {
    setBusy(true);
    setMsg("");
    const r = await openCashSession(v);
    setBusy(false);
    if (!r.ok) return setMsg(r.message ?? "Gagal.");
    router.refresh();
  }
  const m = step > 0 ? mesin[step - 1] : null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/50 sm:p-4">
    <section role="dialog" aria-modal="true" className="w-full max-w-lg space-y-3 rounded-2xl border bg-background p-5 shadow-lg max-sm:min-h-full max-sm:rounded-none max-sm:border-0">
      <div>
        {total > 1 && <p className="text-12 text-muted-foreground tabular-nums">Langkah {step + 1} dari {total}</p>}
        <h2 className="text-16 font-semibold">{m ? "Foto Counter Mesin Senar" : "Buka Saldo Kasir"}</h2>
        <p className="text-12 text-muted-foreground">
          {m ? "Foto layar counter, lalu cek angka yang terbaca." : "Input saldo awal laci + EDC sebelum mulai. Wajib (sekali per cabang/hari)."}
        </p>
      </div>
      {m ? (
        <SatuMesin key={m.id} m={m} onDone={() => (step < mesin.length ? setStep(step + 1) : submit())} />
      ) : (
        <AmountGrid v={v} set={setV} />
      )}
      {msg && <p className="text-12 text-destructive">{msg}</p>}
      {busy && m && <p className="text-12 text-muted-foreground">Membuka saldo…</p>}
      <div className="flex gap-2">
        {step > 0 && <Button variant="outline" disabled={busy} onClick={() => setStep(step - 1)}>Kembali</Button>}
        {!m && (mesin.length ? (
          <Button onClick={() => setStep(1)}>Lanjut</Button>
        ) : (
          <SubmitButton loading={!!busy} disabled={busy} onClick={submit}>Buka saldo</SubmitButton>
        ))}
        {m && msg && <SubmitButton loading={!!busy} disabled={busy} onClick={submit}>Coba buka saldo lagi</SubmitButton>}
      </div>
    </section>
    </div>
  );
}

export function CashCloseForm() {
  const router = useRouter();
  const [v, setV] = useState<Amounts>(empty);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function submit() {
    if (!confirm("Tutup saldo kasir hari ini? Tak bisa diubah.")) return;
    setBusy(true);
    const r = await closeCashSession(v);
    setBusy(false);
    if (!r.ok) return setMsg(r.message ?? "Gagal.");
    router.refresh();
  }
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5">
      <div>
        <h2 className="text-16 font-semibold">Tutup Saldo Kasir</h2>
        <p className="text-12 text-muted-foreground">Hitung fisik cash + saldo akhir EDC sebelum absen pulang.</p>
      </div>
      <AmountGrid v={v} set={setV} />
      {msg && <p className="text-12 text-destructive">{msg}</p>}
      <SubmitButton loading={!!busy} disabled={busy} onClick={submit}>Tutup saldo</SubmitButton>
    </section>
  );
}

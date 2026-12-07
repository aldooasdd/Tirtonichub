"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useKelola } from "@/components/layout/active-role-context";
import { setujuiTransfer, tolakTransfer } from "@/server/actions/cek-transfer";

export function CekTransferAksi({ kode }: { kode: string }) {
  const kelola = useKelola("cek-transfer");
  const router = useRouter();
  const [bank, setBank] = useState("BCA");
  const [alasan, setAlasan] = useState("");
  const [tolak, setTolak] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  if (!kelola) return null;
  const jalan = (f: () => Promise<{ ok: boolean; message?: string }>) =>
    start(async () => {
      const r = await f();
      setMsg({ ok: r.ok, text: r.message ?? "" });
      if (r.ok) router.refresh();
    });
  return (
    <div className="space-y-2 border-t pt-2">
      {!tolak ? (
        <div className="flex flex-wrap gap-2">
          <select value={bank} onChange={(e) => setBank(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-14" aria-label="Masuk ke rekening">
            {["BCA", "Mandiri", "BRI"].map((b) => <option key={b}>{b}</option>)}
          </select>
          <button disabled={pending} onClick={() => jalan(() => setujuiTransfer(kode, bank))} className="h-9 rounded-md bg-primary px-3 text-14 font-semibold text-primary-foreground disabled:opacity-40">Setujui</button>
          <button disabled={pending} onClick={() => setTolak(true)} className="h-9 rounded-md border px-3 text-14">Tolak</button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <input autoFocus value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder="Alasan (mis. dana belum masuk)" className="h-9 min-w-0 flex-1 rounded-md border bg-background px-2 text-14" />
          <button disabled={pending || !alasan.trim()} onClick={() => jalan(() => tolakTransfer(kode, alasan))} className="h-9 rounded-md bg-destructive px-3 text-14 font-semibold text-white disabled:opacity-40">Tolak</button>
          <button onClick={() => setTolak(false)} className="h-9 px-2 text-14 text-muted-foreground">Batal</button>
        </div>
      )}
      {msg && <p className={`text-12 ${msg.ok ? "text-success" : "text-destructive"}`}>{msg.text}</p>}
    </div>
  );
}

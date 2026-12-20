"use client";

import { useState, useTransition } from "react";
import { ubahDataAfiliator } from "@/server/actions/afiliasi";
import { SubmitButton } from "@/components/ui/submit-button";

type Data = { nama: string; alamat: string; wa: string; bank: string; noRekening: string };
const field = "mt-1 h-10 w-full rounded-md border bg-background px-3 text-14";

/** Form ubah data affiliator (nama, alamat, WA, bank, rekening, password). Wajib password saat ini. */
export function Pengaturan({ awal }: { awal: Data }) {
  const [d, setD] = useState({ ...awal, passwordLama: "", passwordBaru: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setD({ ...d, [k]: e.target.value });
  return (
    <form
      className="space-y-3 rounded-2xl border bg-card p-5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await ubahDataAfiliator(d);
          setMsg({ ok: r.ok, text: r.message });
          if (r.ok) setD((x) => ({ ...x, passwordLama: "", passwordBaru: "" }));
        });
      }}
    >
      <label className="block text-12 font-medium">Nama lengkap<input className={field} value={d.nama} onChange={set("nama")} required /></label>
      <label className="block text-12 font-medium">Alamat<textarea className={`${field} h-20 py-2`} value={d.alamat} onChange={set("alamat")} required /></label>
      <label className="block text-12 font-medium">Nomor WA (untuk login)<input className={field} inputMode="tel" value={d.wa} onChange={set("wa")} required /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-12 font-medium">Bank<input className={field} value={d.bank} onChange={set("bank")} required /></label>
        <label className="block text-12 font-medium">Nomor rekening<input className={field} inputMode="numeric" value={d.noRekening} onChange={set("noRekening")} required /></label>
      </div>
      <label className="block text-12 font-medium">Password baru (kosongkan kalau tidak diganti)<input className={field} type="password" autoComplete="new-password" minLength={8} value={d.passwordBaru} onChange={set("passwordBaru")} /></label>
      <hr />
      <label className="block text-12 font-medium">Password saat ini (wajib untuk menyimpan)<input className={field} type="password" autoComplete="current-password" value={d.passwordLama} onChange={set("passwordLama")} required /></label>
      {msg && <p className={`text-14 ${msg.ok ? "text-success" : "text-destructive"}`}>{msg.text}</p>}
      <SubmitButton polos loading={!!pending} disabled={pending} className="h-10 w-full rounded-md bg-primary font-semibold text-primary-foreground disabled:opacity-50">Simpan</SubmitButton>
    </form>
  );
}

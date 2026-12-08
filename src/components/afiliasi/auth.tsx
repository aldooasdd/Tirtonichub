"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { daftarAfiliator, masukAfiliator } from "@/server/actions/afiliasi";

const field = "h-11 w-full rounded-xl border border-white/15 bg-white/10 px-4 text-white placeholder:text-white/50 outline-none focus:border-white/40";
const btn = "h-11 w-full rounded-xl bg-white font-semibold text-black disabled:opacity-60";

function Kartu({ judul, sub, children }: { judul: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[28px] border border-white/15 bg-white/10 p-6 shadow-2xl backdrop-blur-2xl">
      <div className="mb-5 flex flex-col items-center">
        <Image src="/logo-ball.png" alt="Tirtonic" width={40} height={40} className="size-10 object-contain" priority />
        <h1 className="mt-3 text-20 font-semibold text-white">{judul}</h1>
        <p className="mt-1 text-center text-14 text-white/60">{sub}</p>
      </div>
      {children}
    </div>
  );
}

export function MasukAfiliator() {
  const [wa, setWa] = useState("");
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  return (
    <Kartu judul="Portal Affiliator Tirtonic" sub="Masuk pakai nomor WA dan password.">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setMsg("");
          start(async () => {
            const r = await masukAfiliator(wa, pw);
            if (r && !r.ok) setMsg(r.message);
          });
        }}
      >
        <input className={field} inputMode="tel" placeholder="Nomor WA (08…)" value={wa} onChange={(e) => setWa(e.target.value)} required />
        <input className={field} type="password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} required />
        {msg && <p className="text-14 text-red-300">{msg}</p>}
        <button className={btn} disabled={pending}>{pending ? "Masuk…" : "Masuk"}</button>
      </form>
      <p className="mt-4 text-center text-14 text-white/70">
        Belum terdaftar? <Link href="/afiliasi/daftar" className="font-semibold text-white underline">Daftar jadi affiliator</Link>
      </p>
    </Kartu>
  );
}

export function DaftarAfiliator() {
  const [d, setD] = useState({ nama: "", alamat: "", wa: "", bank: "", noRekening: "", password: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setD({ ...d, [k]: e.target.value });
  if (msg?.ok)
    return (
      <Kartu judul="Pendaftaran terkirim" sub={msg.text}>
        <Link href="/afiliasi" className={`${btn} flex items-center justify-center`}>Kembali ke halaman masuk</Link>
      </Kartu>
    );
  return (
    <Kartu judul="Daftar Affiliator" sub="Data dipakai untuk verifikasi & transfer keuntungan.">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await daftarAfiliator(d);
            setMsg({ ok: r.ok, text: r.message });
          });
        }}
      >
        <input className={field} placeholder="Nama lengkap" value={d.nama} onChange={set("nama")} required />
        <textarea className={`${field} h-20 py-2`} placeholder="Alamat" value={d.alamat} onChange={set("alamat")} required />
        <input className={field} inputMode="tel" placeholder="Nomor WA (08…)" value={d.wa} onChange={set("wa")} required />
        <input className={field} placeholder="Bank (BCA, Mandiri, …)" value={d.bank} onChange={set("bank")} required />
        <input className={field} inputMode="numeric" placeholder="Nomor rekening" value={d.noRekening} onChange={set("noRekening")} required />
        <input className={field} type="password" placeholder="Buat password (min. 8 karakter)" minLength={8} value={d.password} onChange={set("password")} required />
        {msg && !msg.ok && <p className="text-14 text-red-300">{msg.text}</p>}
        <button className={btn} disabled={pending}>{pending ? "Mengirim…" : "Daftar"}</button>
      </form>
      <p className="mt-4 text-center text-14 text-white/70">
        Sudah punya akun? <Link href="/afiliasi" className="font-semibold text-white underline">Masuk</Link>
      </p>
    </Kartu>
  );
}

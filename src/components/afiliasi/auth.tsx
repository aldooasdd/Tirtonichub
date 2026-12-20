"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { Phone, Lock, User, MapPin, Landmark, Hash } from "lucide-react";
import { daftarAfiliator, masukAfiliator } from "@/server/actions/afiliasi";
import { SubmitButton } from "@/components/ui/submit-button";

// Sama dengan login Tirtonichub (liquid glass).
const field = "h-12 w-full rounded-2xl border border-white/15 bg-white/10 pl-11 pr-4 text-white placeholder:text-white/50 outline-none backdrop-blur-xl transition focus:border-white/40 focus:bg-white/15";
const btn = "h-12 w-full rounded-2xl bg-black text-16 font-semibold text-white shadow-lg transition hover:bg-black/80 disabled:opacity-60";

function Isian({ icon: Icon, area, ...p }: { icon: typeof Phone; area?: boolean } & React.InputHTMLAttributes<HTMLInputElement> & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <div className="relative">
      <Icon className={`pointer-events-none absolute left-3.5 h-5 w-5 text-white/50 ${area ? "top-3.5" : "top-1/2 -translate-y-1/2"}`} />
      {area ? <textarea {...p} className={`${field} h-24 py-3`} /> : <input {...p} className={field} />}
    </div>
  );
}

function Kartu({ judul, sub, children }: { judul: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-[28px] border border-white/15 bg-white/10 p-6 shadow-2xl backdrop-blur-2xl">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />
      <div className="pointer-events-none absolute -top-24 left-1/2 h-48 w-48 -translate-x-1/2 rounded-full bg-white/20 blur-3xl" />
      <div className="relative mb-6 flex flex-col items-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-white/20 bg-white/15 shadow-lg backdrop-blur-xl">
          <Image src="/logo-ball.png" alt="Tirtonic" width={40} height={40} className="h-10 w-10 object-contain" priority />
        </div>
        <h1 className="mt-4 text-24 font-semibold text-white">{judul}</h1>
        <p className="mt-1 text-center text-14 text-white/60">{sub}</p>
      </div>
      <div className="relative">{children}</div>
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
        <Isian icon={Phone} inputMode="tel" autoComplete="tel" placeholder="Nomor WA (08…)" value={wa} onChange={(e) => setWa(e.target.value)} required />
        <Isian icon={Lock} type="password" autoComplete="current-password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} required />
        {msg && <p className="text-14 text-red-300">{msg}</p>}
        <SubmitButton polos loading={!!pending} className={btn} disabled={pending}>Masuk</SubmitButton>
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
        <Isian icon={User} placeholder="Nama lengkap" value={d.nama} onChange={set("nama")} required />
        <Isian icon={MapPin} area placeholder="Alamat" value={d.alamat} onChange={set("alamat")} required />
        <Isian icon={Phone} inputMode="tel" placeholder="Nomor WA (08…)" value={d.wa} onChange={set("wa")} required />
        <Isian icon={Landmark} placeholder="Bank (BCA, Mandiri, …)" value={d.bank} onChange={set("bank")} required />
        <Isian icon={Hash} inputMode="numeric" placeholder="Nomor rekening" value={d.noRekening} onChange={set("noRekening")} required />
        <Isian icon={Lock} type="password" autoComplete="new-password" placeholder="Buat password (min. 8 karakter)" minLength={8} value={d.password} onChange={set("password")} required />
        {msg && !msg.ok && <p className="text-14 text-red-300">{msg.text}</p>}
        <SubmitButton polos loading={!!pending} className={btn} disabled={pending}>Daftar</SubmitButton>
      </form>
      <p className="mt-4 text-center text-14 text-white/70">
        Sudah punya akun? <Link href="/afiliasi" className="font-semibold text-white underline">Masuk</Link>
      </p>
    </Kartu>
  );
}

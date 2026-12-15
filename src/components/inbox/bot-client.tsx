"use client";

import { useState, useTransition } from "react";
import { latihBotAksi, ujiBot } from "@/server/actions/bot-malam";

const btn = "h-9 rounded-md border px-3 text-14 font-medium hover:bg-muted disabled:opacity-50";

export function LatihBot() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        className={btn}
        disabled={pending}
        onClick={() => start(async () => { setMsg("Membaca riwayat chat… (1–3 menit)"); setMsg((await latihBotAksi()).message); })}
      >
        {pending ? "Melatih…" : "Latih sekarang"}
      </button>
      {msg && <span className="text-14 text-muted-foreground">{msg}</span>}
    </div>
  );
}

type Baris = { dir: "in" | "out"; text: string; catatan?: string };

export function UjiBot() {
  const [chat, setChat] = useState<Baris[]>([]);
  const [teks, setTeks] = useState("");
  const [pending, start] = useTransition();
  const kirim = () => {
    const t = teks.trim();
    if (!t) return;
    const baru: Baris[] = [...chat, { dir: "in", text: t }];
    setChat(baru);
    setTeks("");
    start(async () => {
      const r = await ujiBot(baru.map(({ dir, text }) => ({ dir, text })));
      if ("error" in r) return setChat([...baru, { dir: "out", text: "", catatan: `Gagal: ${r.error}` }]);
      const out: Baris[] = r.pesan.map((p) => ({ dir: "out", text: p }));
      if (!out.length) out.push({ dir: "out", text: "", catatan: "(bot tidak membalas)" });
      if (r.perluOs) out[out.length - 1].catatan = `Perlu OS: ${r.alasan || "-"}`;
      setChat([...baru, ...out]);
    });
  };
  return (
    <div className="space-y-3">
      <div className="space-y-2 rounded-md border bg-background p-3">
        {chat.length === 0 && <p className="text-14 text-muted-foreground">Mis. &quot;kak asics gel resolution 42 ready?&quot;</p>}
        {chat.map((m, i) => (
          <div key={i} className={m.dir === "in" ? "flex justify-start" : "flex flex-col items-end"}>
            {m.text && <p className={`max-w-[80%] whitespace-pre-wrap rounded-lg px-3 py-2 text-14 ${m.dir === "in" ? "bg-muted" : "bg-primary text-primary-foreground"}`}>{m.text}</p>}
            {m.catatan && <p className="text-12 text-muted-foreground">{m.catatan}</p>}
          </div>
        ))}
        {pending && <p className="text-right text-12 text-muted-foreground">mengetik…</p>}
      </div>
      <div className="flex gap-2">
        <input value={teks} onChange={(e) => setTeks(e.target.value)} onKeyDown={(e) => e.key === "Enter" && kirim()} placeholder="Pesan pelanggan" className="h-9 flex-1 rounded-md border bg-background px-3 text-14" />
        <button className={btn} disabled={pending} onClick={kirim}>Kirim</button>
        <button className={btn} disabled={pending} onClick={() => setChat([])}>Ulang</button>
      </div>
    </div>
  );
}

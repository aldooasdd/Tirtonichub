"use client";

import { useRef, useState, useTransition } from "react";
import { latihBotAksi, ujiBot } from "@/server/actions/bot-malam";
import { SubmitButton } from "@/components/ui/submit-button";

const btn = "h-9 rounded-md border px-3 text-14 font-medium hover:bg-muted disabled:opacity-50";

export function LatihBot() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <SubmitButton polos loading={!!pending}
        className={btn}
        disabled={pending}
        onClick={() => start(async () => { setMsg("Membaca riwayat chat… (1–3 menit)"); setMsg((await latihBotAksi()).message); })}
      >
        {"Latih sekarang"}
      </SubmitButton>
      {msg && <span className="text-14 text-muted-foreground">{msg}</span>}
    </div>
  );
}

type Baris = { dir: "in" | "out"; text: string; img?: string; catatan?: string };

/** Foto → JPEG maks 1280 px (data URL) supaya ringan dikirim ke AI. */
async function kecilkan(f: File): Promise<string> {
  const bmp = await createImageBitmap(f);
  const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

export function UjiBot() {
  const [chat, setChat] = useState<Baris[]>([]);
  const [teks, setTeks] = useState("");
  const [foto, setFoto] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const kirim = () => {
    const t = teks.trim();
    if (!t && !foto) return;
    const baru: Baris[] = [...chat, { dir: "in", text: t || "[Foto]", ...(foto ? { img: foto } : {}) }];
    setChat(baru);
    setTeks("");
    setFoto(null);
    start(async () => {
      const r = await ujiBot(baru.map(({ dir, text, img }) => ({ dir, text, img })));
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
            {m.img && (
              // eslint-disable-next-line @next/next/no-img-element -- foto uji coba (data URL)
              <img src={m.img} alt="" className="mb-1 max-h-48 max-w-[60%] rounded-lg border object-contain" />
            )}
            {m.text && m.text !== "[Foto]" && <p className={`max-w-[80%] whitespace-pre-wrap rounded-lg px-3 py-2 text-14 ${m.dir === "in" ? "bg-muted" : "bg-primary text-primary-foreground"}`}>{m.text}</p>}
            {m.catatan && <p className="text-12 text-muted-foreground">{m.catatan}</p>}
          </div>
        ))}
        {pending && <p className="text-right text-12 text-muted-foreground">mengetik…</p>}
      </div>
      {foto && (
        <div className="flex items-center gap-2 text-12 text-muted-foreground">
          {/* eslint-disable-next-line @next/next/no-img-element -- pratinjau foto */}
          <img src={foto} alt="" className="size-12 rounded-md border object-cover" />
          <button className="underline" onClick={() => setFoto(null)}>Hapus foto</button>
        </div>
      )}
      <div className="flex gap-2">
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) setFoto(await kecilkan(f)); }} />
        <button className={btn} disabled={pending} onClick={() => fileRef.current?.click()}>Foto</button>
        <input value={teks} onChange={(e) => setTeks(e.target.value)} onKeyDown={(e) => e.key === "Enter" && kirim()} placeholder="Pesan pelanggan" className="h-9 flex-1 rounded-md border bg-background px-3 text-14" />
        <SubmitButton polos loading={!!pending} className={btn} disabled={pending} onClick={kirim}>Kirim</SubmitButton>
        <SubmitButton polos loading={!!pending} className={btn} disabled={pending} onClick={() => setChat([])}>Ulang</SubmitButton>
      </div>
    </div>
  );
}

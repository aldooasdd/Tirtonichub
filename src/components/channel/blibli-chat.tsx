"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { blibliChat } from "@/server/actions/blibli-orders";

/** Chat Blibli resmi (iframe Seller Center). Token diminta sekali saat dibuka; sesi habis (401) → minta token baru,
 *  maks 1× per 2 menit (limit Blibli 10 token/jam/toko). */
export function BlibliChat({ awal }: { awal?: string | null }) {
  const [url, setUrl] = useState<string | null>(awal ?? null);
  const [err, setErr] = useState("");
  const terakhir = useRef(0);
  const muat = useCallback(async () => {
    if (Date.now() - terakhir.current < 120_000) return;
    terakhir.current = Date.now();
    const r = await blibliChat();
    if (r.ok) { setUrl(r.data ?? null); setErr(""); } else setErr(r.message);
  }, []);
  useEffect(() => {
    const t = setTimeout(() => { if (!awal) void muat(); }, 0);
    const on = (ev: MessageEvent) => {
      if (ev.origin !== "https://seller.blibli.com") return;
      const d = ev.data as { event?: string; eventName?: string } | null;
      if (d?.event === "error" && d.eventName === "401") void muat();
    };
    window.addEventListener("message", on);
    return () => {
      clearTimeout(t);
      window.removeEventListener("message", on);
    };
  }, [muat, awal]);
  if (err) return (
    <div className="space-y-2 p-4 text-14">
      <p className="text-destructive">Chat Blibli gagal dibuka: {err}</p>
      <button onClick={() => { terakhir.current = 0; void muat(); }} className="h-9 rounded-md border px-3 font-medium hover:bg-muted">Coba lagi</button>
    </div>
  );
  if (!url) return <p className="p-4 text-14 text-muted-foreground">Membuka chat Blibli…</p>;
  return <iframe src={url} title="Chat Blibli" className="h-full min-h-[460px] w-full border-0" />;
}

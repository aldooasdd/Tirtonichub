"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Forward, ImagePlus, Package, Reply, Send, Smile, X } from "lucide-react";
import { balasChat, cariChatTujuan, cariProdukInbox, kirimProduk, simpanCatatan, tandaiDibaca, teruskanPesan } from "@/server/actions/inbox";
import { sendChat, sendChatImage } from "@/server/actions/marketplace-chat";
import type { ProdukChat } from "@/server/inbox-satu";
import { SubmitButton } from "@/components/ui/submit-button";

// ponytail: daftar emoji tetap (teks biasa, aman untuk WA/IG/Shopee/Tokopedia); pakai library picker kalau butuh pencarian.
const EMOJI = "😊 😀 😁 😄 🤗 🙏 👍 👌 👏 🙌 💪 ✨ 🎾 🏆 🔥 ❤️ 💯 ✅ 📦 🚚 🛍️ 🎁 💰 🤔 😅 😂 🥰 😍 😉 🙂 😔 😢 😮 👋 🤝 ⏰ 📍 ☺️ 🙏🏻 😁🙌".split(" ");

export type Pesan = { id: string; dir: "in" | "out" | "sys"; text: string; img: string | null; at: number; by: string | null; error: string | null; quote?: string | null; quoteImg?: string | null; aksi?: "wa" | "dm" | null };

/** Tombol per pesan: Balas (kutip, WA) & Teruskan ke chat lain. Balas dikirim ke Composer lewat event "inbox-balas". */
export function AksiPesan({ id, text, balas, kiri }: { id: string; text: string; balas: boolean; kiri: boolean }) {
  const router = useRouter();
  const [buka, setBuka] = useState(false);
  const [q, setQ] = useState("");
  const [hasil, setHasil] = useState<{ id: string; name: string; sub: string }[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, start] = useTransition();
  useEffect(() => {
    if (!buka) return;
    const t = setTimeout(() => { void cariChatTujuan(q).then(setHasil); }, 250);
    return () => clearTimeout(t);
  }, [buka, q]);
  const kirim = (ke: { id: string; name: string }) =>
    start(async () => {
      const r = await teruskanPesan(id, ke.id);
      setMsg(r.ok ? { ok: true, t: `Diteruskan ke ${ke.name}.` } : { ok: false, t: r.message ?? "Gagal." });
      if (r.ok) router.refresh();
    });
  // Gaya WhatsApp: panah kecil di pojok kanan atas bubble (muncul saat kursor di atas bubble; di HP selalu tampil) → menu Balas / Teruskan.
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!menu) return;
    const tutup = () => setMenu(false);
    window.addEventListener("click", tutup);
    return () => window.removeEventListener("click", tutup);
  }, [menu]);
  const item = "flex w-full items-center gap-2 px-3 py-2 text-left text-14 hover:bg-muted";
  return (
    <span className="absolute top-1 right-1 whitespace-normal">
      <button type="button" aria-label="Menu pesan" aria-haspopup="menu" aria-expanded={menu} onClick={(e) => { e.stopPropagation(); setMenu((v) => !v); }} className={`flex size-6 items-center justify-center rounded-full bg-inherit shadow-sm transition-opacity group-hover:opacity-100 focus-visible:opacity-100 ${menu ? "opacity-100" : "opacity-100 md:opacity-0"}`}>
        <ChevronDown className="size-4" />
      </button>
      {menu && (
        <span role="menu" className={`absolute top-7 ${kiri ? "left-0" : "right-0"} z-30 block w-40 overflow-hidden rounded-lg border bg-popover py-1 text-popover-foreground shadow-lg`}>
          {balas && <button type="button" role="menuitem" className={item} onClick={() => window.dispatchEvent(new CustomEvent("inbox-balas", { detail: { id, text } }))}><Reply className="size-4" /> Balas</button>}
          <button type="button" role="menuitem" className={item} onClick={() => { setBuka(true); setMsg(null); }}><Forward className="size-4" /> Teruskan</button>
        </span>
      )}
      {buka && (
        <span role="dialog" aria-label="Teruskan pesan" className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 whitespace-normal text-foreground sm:items-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) setBuka(false); }}>
          <span className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-xl border bg-card shadow-lg sm:max-w-md sm:rounded-xl">
            <span className="block border-b p-3 text-12 text-muted-foreground"><b className="text-foreground">Teruskan:</b> <span className="line-clamp-2">{text}</span></span>
            <span className="flex gap-2 border-b p-2">
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setBuka(false); }} placeholder="Cari nama / nomor" className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-14" />
              <button type="button" onClick={() => setBuka(false)} className="h-9 rounded-md border px-3 text-12">Tutup</button>
            </span>
            <span className="block min-h-0 flex-1 overflow-y-auto">
              {hasil.length === 0 && <span className="block p-3 text-12 text-muted-foreground">Chat tidak ditemukan.</span>}
              {hasil.map((h) => (
                <SubmitButton polos loading={!!busy} key={h.id} type="button" disabled={busy} onClick={() => kirim(h)} className="block w-full border-b px-3 py-2 text-left text-14 hover:bg-muted disabled:opacity-40">
                  <span className="block truncate font-medium">{h.name}</span>
                  <span className="block truncate text-12 text-muted-foreground">{h.sub}</span>
                </SubmitButton>
              ))}
            </span>
            {msg && <span role="status" className={`block p-2 text-12 ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.t}</span>}
          </span>
        </span>
      )}
    </span>
  );
}
const rupiah = (n: number) => "Rp" + new Intl.NumberFormat("id-ID").format(n);

/** Segarkan halaman berkala (hanya saat tab terlihat) + tandai chat terbuka sudah dibaca. */
export function InboxLive({ markRead, pollMs }: { markRead: string | null; pollMs: number }) {
  const router = useRouter();
  // ponytail: polling router.refresh; ganti ke SSE kalau chat ramai.
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) router.refresh(); }, pollMs);
    return () => clearInterval(id);
  }, [router, pollMs]);
  useEffect(() => { if (markRead) void tandaiDibaca(markRead); }, [markRead]);
  return null;
}

/** Gulir ke pesan terbaru saat chat dibuka / ada pesan baru. */
export function KeBawah({ k }: { k: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: "end" }); }, [k]);
  return <div ref={ref} />;
}

/** Kolom balas: teks (Enter kirim), foto, template, "/" = cari produk → kirim foto / harga / link. */
export function Composer({ target, toId, nama, kanal, templates, info }: { target: string; toId: string; nama: string; kanal: "SHOPEE" | "TOKOPEDIA" | "WEB"; templates: { judul: string; teks: string }[]; info: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [emo, setEmo] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  /** Sisipkan emoji di posisi kursor. */
  const sisip = (e: string) => {
    const el = ta.current;
    const a = el?.selectionStart ?? text.length;
    const b = el?.selectionEnd ?? text.length;
    setText(text.slice(0, a) + e + text.slice(b));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a + e.length, a + e.length); });
  };
  const [foto, setFoto] = useState<File | null>(null);
  const [balas, setBalas] = useState<{ id: string; text: string } | null>(null);
  useEffect(() => {
    const f = (e: Event) => { setBalas((e as CustomEvent<{ id: string; text: string }>).detail); ta.current?.focus(); };
    window.addEventListener("inbox-balas", f);
    return () => window.removeEventListener("inbox-balas", f);
  }, []);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [cari, setCari] = useState<string | null>(null); // null = pemilih produk tertutup
  const [hasil, setHasil] = useState<ProdukChat[]>([]);
  const [busy, start] = useTransition();
  const mp = kanal !== "WEB";
  const sep = target.indexOf(":");
  const convId = target.slice(sep + 1);
  const fotoOk = kanal !== "SHOPEE";

  useEffect(() => {
    if (cari === null) return;
    const id = setTimeout(() => { void cariProdukInbox(cari, kanal).then(setHasil); }, 250);
    return () => clearTimeout(id);
  }, [cari, kanal]);

  const selesai = (r: { ok: boolean; message?: string }, ok: string) => {
    setMsg(r.ok ? { ok: true, t: ok } : { ok: false, t: r.message ?? "Gagal." });
    router.refresh();
    return r.ok;
  };
  const kirim = () => {
    if ((!text.trim() && !foto) || busy) return;
    setMsg(null);
    start(async () => {
      let r: { ok: boolean; message?: string } = { ok: true };
      if (mp) {
        if (foto) {
          const fd = new FormData();
          fd.set("platform", kanal);
          fd.set("convId", convId);
          fd.set("file", foto);
          r = await sendChatImage(fd);
        }
        if (r.ok && text.trim()) r = await sendChat(kanal, convId, toId, text);
      } else {
        const fd = new FormData();
        fd.set("threadId", convId);
        fd.set("text", text);
        if (foto) fd.set("foto", foto);
        if (balas) fd.set("replyTo", balas.id);
        r = await balasChat(fd);
      }
      if (selesai(r, "Terkirim.")) { setText(""); setFoto(null); setBalas(null); }
    });
  };
  const produk = (key: string, aksi: "foto" | "harga" | "link") =>
    start(async () => {
      const r = await kirimProduk(target, toId, key, aksi, nama);
      if (selesai(r, aksi === "foto" ? "Foto & harga terkirim." : aksi === "harga" ? "Harga terkirim." : "Link terkirim.")) { setCari(null); setText(""); }
    });

  return (
    <div className="relative space-y-2 border-t p-2">
      {cari !== null && (
        // Lembar tetap di layar (fixed), tidak ikut terpotong kotak chat di HP / layar pendek.
        <div role="dialog" aria-label="Cari produk" className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) setCari(null); }}>
        <div className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-xl border bg-card shadow-lg sm:max-w-2xl sm:rounded-xl">
          <div className="flex items-center gap-2 border-b p-2">
            <input autoFocus value={cari} onChange={(e) => setCari(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setCari(null); }} placeholder="Ketik nama produk / SKU" className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-14" />
            <button type="button" onClick={() => setCari(null)} className="h-9 rounded-md border px-3 text-12">Tutup</button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {hasil.length === 0 && <p className="p-3 text-12 text-muted-foreground">Produk tidak ditemukan.</p>}
            {hasil.map((p) => (
              <div key={p.key} className="grid grid-cols-[48px_minmax(0,1fr)] gap-2 border-b p-2 sm:grid-cols-[48px_minmax(0,1fr)_auto] sm:items-center">
                {p.img ? (
                  // eslint-disable-next-line @next/next/no-img-element -- foto produk CDN marketplace
                  <img src={p.img} alt="" className="size-12 rounded-md object-cover" />
                ) : <span className="size-12 rounded-md bg-muted" />}
                <div className="min-w-0 text-14">
                  <p className="truncate font-medium">{p.name}</p>
                  <p className="text-12 text-muted-foreground">{rupiah(p.price)}{mp ? ` · harga ${kanal === "SHOPEE" ? "Shopee" : "Tokopedia"}` : ""}</p>
                  <p className="truncate text-12 text-muted-foreground">{p.stok}</p>
                </div>
                <div className="col-span-2 flex flex-wrap justify-end gap-1 sm:col-span-1">
                  <SubmitButton polos loading={!!busy} type="button" disabled={busy} onClick={() => produk(p.key, "foto")} className="h-8 rounded-md bg-primary px-2 text-12 font-semibold text-primary-foreground disabled:opacity-40">{kanal === "TOKOPEDIA" ? "Kartu produk" : kanal === "SHOPEE" ? "Kirim info" : "Kirim foto"}</SubmitButton>
                  <SubmitButton polos loading={!!busy} type="button" disabled={busy} onClick={() => produk(p.key, "harga")} className="h-8 rounded-md border px-2 text-12 font-semibold disabled:opacity-40">Kirim harga</SubmitButton>
                  {kanal !== "TOKOPEDIA" && <SubmitButton polos loading={!!busy} type="button" disabled={busy} onClick={() => produk(p.key, "link")} className="h-8 rounded-md border px-2 text-12 font-semibold disabled:opacity-40">Link</SubmitButton>}
                </div>
              </div>
            ))}
          </div>
        </div>
        </div>
      )}
      <div className="flex max-h-20 flex-wrap gap-1 overflow-y-auto">
        <button type="button" onClick={() => setCari("")} className="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-12 font-semibold hover:bg-muted"><Package className="size-3.5" /> Foto & harga produk</button>
        {templates.map((t, i) => (
          <button key={i} type="button" onClick={() => setText((v) => (v ? `${v}\n${t.teks}` : t.teks))} className="h-7 rounded-md border px-2 text-12 font-medium hover:bg-muted">{t.judul}</button>
        ))}
      </div>
      {balas && (
        <div className="flex items-start gap-2 rounded-md border-l-4 border-primary bg-muted px-2 py-1 text-12">
          <span className="min-w-0 flex-1"><b>Membalas:</b> <span className="line-clamp-2 whitespace-pre-wrap">{balas.text}</span></span>
          <button type="button" aria-label="Batal balas" onClick={() => setBalas(null)}><X className="size-3.5" /></button>
        </div>
      )}
      {foto && <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-12">{foto.name}<button type="button" aria-label="Batal foto" onClick={() => setFoto(null)}><X className="size-3" /></button></span>}
      {emo && (
        <div className="flex max-h-32 flex-wrap gap-0.5 overflow-y-auto rounded-md border bg-background p-1">
          {EMOJI.map((e) => (
            <button key={e} type="button" onClick={() => sisip(e)} className="size-9 rounded-md text-20 hover:bg-muted">{e}</button>
          ))}
        </div>
      )}
      <div className="flex items-end gap-2">
        <button type="button" onClick={() => setEmo((v) => !v)} aria-label="Emoji" aria-pressed={emo} className={`flex size-10 shrink-0 items-center justify-center rounded-md border hover:bg-muted ${emo ? "bg-muted" : ""}`}>
          <Smile className="size-4" />
        </button>
        <label title={fotoOk ? "Kirim foto" : "Kirim foto ke Shopee belum didukung API"} className={`flex size-10 shrink-0 items-center justify-center rounded-md border ${fotoOk ? "cursor-pointer hover:bg-muted" : "opacity-40"}`}>
          <ImagePlus className="size-4" />
          <span className="sr-only">Foto</span>
          <input type="file" disabled={!fotoOk} accept={mp ? "image/jpeg,image/png,image/webp,image/gif" : "image/jpeg,image/png"} className="sr-only" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} />
        </label>
        <textarea
          ref={ta}
          value={text}
          onChange={(e) => { const v = e.target.value; if (v.startsWith("/")) { setCari(v.slice(1)); setText(""); } else setText(v); }}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); kirim(); } }}
          rows={2}
          placeholder="Ketik balasan… atau / untuk produk (Enter kirim, Shift+Enter baris baru)"
          className="min-h-10 flex-1 resize-none rounded-md border bg-background px-3 py-2 text-14"
        />
        <SubmitButton polos loading={!!busy} type="button" onClick={kirim} disabled={busy || (!text.trim() && !foto)} aria-label="Kirim" className="flex h-10 items-center rounded-md bg-primary px-4 text-primary-foreground disabled:opacity-40">
          <Send className="size-4" />
        </SubmitButton>
      </div>
      {msg && <p role="status" className={`text-12 ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.t}</p>}
      {info && <p className="text-12 text-muted-foreground">{info}</p>}
    </div>
  );
}

/** Catatan admin per chat. */
export function Catatan({ k, teks }: { k: string; teks: string }) {
  const [v, setV] = useState(teks);
  const [busy, start] = useTransition();
  const [ok, setOk] = useState(false);
  return (
    <div className="space-y-1">
      <textarea value={v} onChange={(e) => { setV(e.target.value); setOk(false); }} rows={4} placeholder="Mis. suka raket kontrol, grip 2, ambil di Jogja" className="w-full resize-none rounded-md border bg-background px-2 py-1.5 text-12" />
      <SubmitButton polos loading={!!busy} type="button" disabled={busy || v === teks} onClick={() => start(async () => { await simpanCatatan(k, v); setOk(true); })} className="h-8 rounded-md border px-3 text-12 font-semibold disabled:opacity-40">
        {ok ? "Tersimpan" : "Simpan catatan"}
      </SubmitButton>
    </div>
  );
}

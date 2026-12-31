"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck } from "lucide-react";

export type DisplayMsg =
  | { type: "cart"; lines: { name: string; qty: number; total: number }[]; subtotal: number; discount: number; poin?: number; total: number; sales: string; pelanggan?: string | null; member?: { tier: string; balance: number } | null }
  | { type: "done"; total: number; change: number }
  | { type: "qris"; url: string; total: number }
  | { type: "idle" };

export const DISPLAY_CHANNEL = "tirtonic-pos-layar";

/** QR Midtrans: gambar (Core API) atau halaman Snap (iframe, Snap mengizinkan disematkan). */
export function QrisView({ url, kecil = false }: { url: string; kecil?: boolean }) {
  if (url.includes("/snap/"))
    // sandbox tanpa allow-top-navigation: halaman Snap (tombol "Cek status" / tutup otomatis setelah lunas) tidak boleh
    // mengalihkan seluruh halaman kasir → dulu kasir termuat ulang, keranjang & nota QRIS hilang
    return <iframe src={url} title="QRIS" sandbox="allow-scripts allow-same-origin allow-forms allow-popups" className={`rounded-lg border bg-white ${kecil ? "h-[480px] w-[320px]" : "h-[620px] w-[400px]"}`} />;
  // eslint-disable-next-line @next/next/no-img-element -- gambar QR dari Midtrans
  return <img src={url} alt="QRIS" className={`rounded-lg border bg-white ${kecil ? "h-40 w-40 p-1" : "h-72 w-72 p-2"}`} />;
}
// Halaman Snap butuh ±460×820 px. Layar pembeli yang lebih pendek (mis. Display size iMin diperbesar) → QR terpotong.
// ponytail: render ukuran tetap lalu diperkecil (transform) sesuai ruang; ubah SNAP_H kalau Midtrans mengubah tinggi halaman.
const SNAP_W = 460, SNAP_H = 820;
function SnapPas({ url }: { url: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ukur = () => setK(Math.min(1, el.clientHeight / SNAP_H, el.clientWidth / SNAP_W));
    ukur();
    const ro = new ResizeObserver(ukur);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="flex h-full justify-center overflow-hidden bg-white">
      <iframe src={url} title="QRIS" style={{ width: SNAP_W, height: SNAP_H, transform: `scale(${k})`, transformOrigin: "top center", flexShrink: 0 }} />
    </div>
  );
}

type Slide = { id: string; url: string; isVideo: boolean };
const rp = (n: number) => "Rp " + n.toLocaleString("id-ID");

/** Layar pembeli: panel belanja kiri + campaign/QRIS kanan + teks berjalan; transaksi berhasil layar penuh. */
export function CustomerDisplay({ branch, slides, versi }: { branch: string; slides: Slide[]; versi: string }) {
  const [msg, setMsg] = useState<DisplayMsg>({ type: "idle" });
  const [last, setLast] = useState<Extract<DisplayMsg, { type: "cart" }> | null>(null); // keranjang tetap tampil saat QRIS
  const [i, setI] = useState(0);
  const router = useRouter();

  // Banner baru/nonaktif dari Channel → Banner Layar POS ikut tanpa buka ulang layar (state keranjang tetap).
  // Deploy baru → muat ulang penuh (refresh saja tak mengganti kode lama); hanya saat tak ada keranjang/QRIS.
  const idleRef = useRef(true);
  useEffect(() => { idleRef.current = msg.type === "idle"; }, [msg.type]);
  useEffect(() => {
    const t = setInterval(async () => {
      const v = await fetch("/api/versi", { cache: "no-store" }).then((r) => (r.ok ? r.text() : null)).catch(() => null);
      if (v && v !== versi && idleRef.current) location.reload();
      else router.refresh();
    }, 60_000);
    return () => clearInterval(t);
  }, [router, versi]);

  // Kasir (/pos) mengirim isi keranjang lewat BroadcastChannel di perangkat yang sama.
  useEffect(() => {
    const ch = new BroadcastChannel(DISPLAY_CHANNEL);
    let t: ReturnType<typeof setTimeout> | undefined;
    ch.onmessage = (e: MessageEvent<DisplayMsg>) => {
      clearTimeout(t);
      setMsg(e.data);
      if (e.data.type === "cart") setLast(e.data);
      else if (e.data.type !== "qris") setLast(null);
      if (e.data.type === "done") t = setTimeout(() => setMsg({ type: "idle" }), 10_000);
    };
    return () => { clearTimeout(t); ch.close(); };
  }, []);

  // Gambar 8 detik; video sampai selesai (onEnded).
  const cur = slides.length ? slides[i % slides.length] : null;
  useEffect(() => {
    if (msg.type === "qris" || msg.type === "done" || !cur || cur.isVideo || slides.length < 2) return;
    const t = setTimeout(() => setI((n) => n + 1), 8_000);
    return () => clearTimeout(t);
  }, [i, cur, msg.type, slides.length]);

  if (msg.type === "done")
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-5 bg-white text-[#1a1a1a]">
        <CircleCheck className="h-28 w-28 text-[#22c55e]" />
        <p className="text-[48px] font-bold">Transaksi berhasil</p>
        <p className="text-20 text-[#8a8a8e]">Pembayaran {rp(msg.total)} diterima. Terima kasih sudah belanja di Tirtonic!</p>
        {msg.change > 0 && (
          <div className="rounded-lg bg-[#f5f5f5] px-8 py-4 text-center">
            <p className="text-14 text-[#8a8a8e]">Kembalian</p>
            <p className="text-[28px] font-bold">{rp(msg.change)}</p>
          </div>
        )}
      </div>
    );

  // Susunan seperti layar pembeli Accurate: panel belanja kiri, campaign kanan, teks berjalan bawah.
  const cart = msg.type === "cart" ? msg : msg.type === "qris" ? last : null;
  const jumlah = cart ? cart.lines.reduce((n, l) => n + l.qty, 0) : 0;
  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#1a1a1a] text-white">
      <div className="flex min-h-0 flex-1">
        <div className="flex w-[34%] min-w-[260px] flex-col border-r border-white/10">
          <div className="border-b border-white/10 px-6 py-5">
            <div className="flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-ball.png" alt="" className="h-7 w-7 invert" />
              <span className="text-20 font-bold">Tirtonic Store</span>
              <span className="ml-auto text-12 text-white/50">{branch}</span>
            </div>
            <div className="mt-4 space-y-1 text-14">
              <p><span className="inline-block w-24 text-white/50">Kasir</span>{cart?.sales ?? "-"}</p>
              <p><span className="inline-block w-24 text-white/50">Pelanggan</span>{cart?.pelanggan || "-"}</p>
              {cart?.member && (
                <>
                  <p><span className="inline-block w-24 text-white/50">Member</span>{cart.member.tier}</p>
                  <p><span className="inline-block w-24 text-white/50">Ace Points</span><span className="font-semibold tabular-nums">{cart.member.balance.toLocaleString("id-ID")} poin</span><span className="text-white/50"> · {rp(cart.member.balance * 1000)}</span></p>
                </>
              )}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden px-6 py-3">
            {cart?.lines.slice(-9).map((l, k) => (
              <div key={k} className="flex items-baseline gap-3 border-b border-white/10 py-2.5 text-14">
                <span className="w-9 shrink-0 text-white/50">{l.qty}x</span>
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
                <span className="font-semibold tabular-nums">{rp(l.total)}</span>
              </div>
            ))}
            {!cart && <p className="pt-10 text-center text-14 text-white/40">Selamat datang di Tirtonic</p>}
          </div>
          <div className="space-y-1.5 border-t border-white/10 px-6 py-4 text-14">
            <div className="flex justify-between"><span className="text-white/50">Total barang</span><span className="tabular-nums">{jumlah}</span></div>
            <div className="flex justify-between"><span className="text-white/50">Diskon / promo</span><span className="tabular-nums">{cart?.discount ? `- ${rp(cart.discount)}` : rp(0)}</span></div>
            {!!cart?.poin && <div className="flex justify-between text-[#4ade80]"><span>Pakai Ace Points</span><span className="tabular-nums">- {rp(cart.poin)}</span></div>}
            <div className="flex items-baseline justify-between pt-2"><span className="text-18 font-semibold">Total</span><span className="text-[34px] font-bold tabular-nums">{rp(cart?.total ?? 0)}</span></div>
          </div>
        </div>
        <div className="relative min-w-0 flex-1 bg-black">
          {msg.type === "qris" && msg.url.includes("/snap/") ? (
            // ponytail: Snap sudah memuat nominal + QR; beri tinggi penuh supaya QR tidak terpotong. Core API (MIDTRANS_MODE=core) → kartu QR di bawah.
            <SnapPas url={msg.url} />
          ) : msg.type === "qris" ? (
            <div className="flex h-full items-center justify-center bg-[#f2f2f3] p-8 text-[#1a1a1a]">
              <div className="flex flex-col items-center rounded-2xl bg-white px-12 py-8 shadow-[0_8px_30px_rgba(0,0,0,0.08)]">
                <p className="text-16 text-[#6b6b70]">Bayar dengan QRIS</p>
                <p className="mt-1 text-[40px] font-bold tabular-nums">{rp(msg.total)}</p>
                {/* eslint-disable-next-line @next/next/no-img-element -- gambar QR dari Midtrans */}
                <img src={msg.url} alt="QRIS" className="mt-5 h-[min(360px,50vh)] w-[min(360px,50vh)] rounded-xl border border-black/10 bg-white p-3" />
                <p className="mt-5 text-14 text-[#6b6b70]">Scan dengan aplikasi e-wallet atau m-banking apa pun</p>
                <p className="mt-2 flex items-center gap-2 text-12 text-[#8a8a8e]">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-[#22c55e]" />
                  Menunggu pembayaran
                </p>
              </div>
            </div>
          ) : cur ? (
            <div className="relative h-full w-full">
              {/* Semua foto dimuat sekaligus & ditumpuk: ganti slide = ganti opacity, tanpa nunggu unduh. */}
              {slides.map((s) =>
                s.isVideo ? null : (
                  // eslint-disable-next-line @next/next/no-img-element -- campaign dari storage
                  <img key={s.id} src={s.url} alt="" decoding="async" className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${s.id === cur.id ? "opacity-100" : "opacity-0"}`} />
                ),
              )}
              {cur.isVideo && (
                <video key={cur.id} src={cur.url} autoPlay muted playsInline loop={slides.length < 2} onEnded={() => setI((n) => n + 1)} onError={() => setTimeout(() => setI((n) => n + 1), 3_000)} className="absolute inset-0 h-full w-full object-cover" />
              )}
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-ball.png" alt="" className="h-20 w-20 invert" />
              <p className="text-[32px] font-bold">Tirtonic Tennis Store</p>
              <p className="text-16 text-white/50">Authentic · Trusted · Specialized</p>
            </div>
          )}
        </div>
      </div>
      <div className="overflow-hidden whitespace-nowrap border-t border-white/10 py-2 text-14 font-bold text-white/80">
        <style>{`@keyframes jalan { from { transform: translateX(0) } to { transform: translateX(-50%) } }`}</style>
        <div className="inline-block" style={{ animation: "jalan 30s linear infinite" }}>
          {Array.from({ length: 4 }, () => "Tirtonic Tennis Store  •  Jogja - Solo - Semarang  •  Authentic - Trusted - Specialized  •  ").join("")}
        </div>
      </div>
    </div>
  );
}

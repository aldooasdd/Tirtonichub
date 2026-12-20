"use client";

import { useLayoutEffect, useRef, type ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import type { VariantProps } from "class-variance-authority";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Tombol proses (sama dengan tirtonic.com): diklik → susut jadi kotak + spinner → sukses: centang → melebar lagi;
// gagal: langsung melebar tanpa centang. Terkunci selama proses (cegah klik dobel).
// - Di dalam <form action>: status dari useFormStatus. Proses sendiri (fetch/onClick/transition): kirim `loading`.
// - `gagal` = aksi selesai tapi error. Dibaca lewat ref sesaat setelah busy selesai (state error baru ter-update sesudahnya).
// - Satu state busy dipakai banyak tombol (daftar Setujui/Tolak): hanya tombol yang diklik yang beranimasi.
// - `polos` = tanpa style Button shadcn (className pemanggil saja), untuk <button> mentah yang sudah punya style sendiri.
// Animasi lewat DOM (style + data-tahap, CSS di globals.css), BUKAN state React: setState di tengah server action
// bikin useFormStatus melapor pending=false padahal aksi masih jalan.
// tombol proses yang terakhir diklik (satu halaman): hanya dia yang beranimasi saat state busy bersama menyala
let terakhir: HTMLButtonElement | null = null;

type Props = ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { loading?: boolean; gagal?: boolean; polos?: boolean };

export function SubmitButton({ className, children, loading, gagal, polos, variant, size, disabled, type = "submit", onClick, ...rest }: Props) {
  const { pending } = useFormStatus();
  const busy = loading ?? (type === "submit" && pending);
  const ref = useRef<HTMLButtonElement>(null);
  const gagalRef = useRef(gagal);
  useLayoutEffect(() => { gagalRef.current = gagal; }); // state.error ter-update sesudah busy selesai → dibaca di timer
  const diklik = useRef(false);
  const jalan = useRef<{ w: number; mulai: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>[]>([]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const tunda = (ms: number, f: () => void) => timer.current.push(setTimeout(f, ms));
    const lepas = () => {
      el.style.width = el.style.minWidth = el.style.paddingLeft = el.style.paddingRight = "";
      el.style.display = el.style.marginLeft = el.style.marginRight = "";
      delete el.dataset.tahap;
      jalan.current = null;
    };
    const melebar = () => {
      el.style.width = `${jalan.current?.w ?? el.offsetWidth}px`;
      el.style.paddingLeft = el.style.paddingRight = "";
      el.dataset.tahap = "kembali";
      tunda(320, lepas);
    };

    // loading bersama banyak tombol → hanya yang diklik; submit form (Enter) → tetap beranimasi
    if (busy && !jalan.current && ((diklik.current && terakhir === el) || (loading === undefined && type === "submit"))) {
      timer.current.forEach(clearTimeout);
      timer.current = [];
      const w = el.offsetWidth, h = el.offsetHeight;
      jalan.current = { w, mulai: Date.now() };
      if (w >= (el.parentElement?.clientWidth ?? Infinity) - 2) { el.style.display = "flex"; el.style.marginLeft = el.style.marginRight = "auto"; } // w-full → ke tengah
      el.style.minWidth = "0";
      el.style.width = `${w}px`;
      void el.offsetWidth; // paksa reflow: lebar awal terkunci dulu supaya transisi jalan
      el.style.width = `${h}px`;
      el.style.paddingLeft = el.style.paddingRight = "0";
      el.dataset.tahap = "loading";
    } else if (!busy) {
      diklik.current = false;
      if (jalan.current && el.dataset.tahap === "loading")
        // spinner minimal ±650 ms supaya animasi susut selesai walau server cepat
        tunda(Math.max(80, 650 - (Date.now() - jalan.current.mulai)), () => {
          if (gagalRef.current) return melebar();
          el.dataset.tahap = "done";
          tunda(750, melebar);
        });
    }
  }, [busy, loading, type]);

  useLayoutEffect(() => () => timer.current.forEach(clearTimeout), []);
  // klik yang tidak memulai proses (validasi gagal, batal di konfirmasi) → lupakan setelah 60 dtk (pilih file bisa lama)
  const tandaKlik = () => { timer.current.push(setTimeout(() => { if (!jalan.current) diklik.current = false; }, 60_000)); };

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy}
      onClick={(e) => { diklik.current = true; terakhir = e.currentTarget; tandaKlik(); onClick?.(e); }}
      className={cn(polos ? "" : buttonVariants({ variant, size }), className, "tombol-proses relative overflow-hidden")}
      {...rest}
    >
      <span className="tp-isi inline-flex items-center justify-center gap-[inherit] whitespace-nowrap">{children}</span>
      <span className="tp-spin absolute inset-0 items-center justify-center" aria-hidden>
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
      </span>
      <span className="tp-cek absolute inset-0 items-center justify-center" aria-hidden>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </span>
    </button>
  );
}

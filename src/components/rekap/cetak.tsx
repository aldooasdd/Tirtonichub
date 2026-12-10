"use client";

import { Printer } from "lucide-react";

/** Tombol Export PDF: dialog cetak browser → "Simpan sebagai PDF". Tidak ikut tercetak. */
export function TombolCetak() {
  return (
    <button type="button" onClick={() => window.print()} className="no-print fixed right-6 bottom-6 z-10 inline-flex items-center gap-2 rounded-full bg-[#2f5d6b] px-5 py-3 font-semibold text-white shadow-lg">
      <Printer className="size-4" /> Export PDF
    </button>
  );
}

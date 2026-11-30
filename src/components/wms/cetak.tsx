"use client";

export function CetakButton({ label = "Cetak" }: { label?: string }) {
  return <button type="button" onClick={() => window.print()} className="h-9 rounded-md border px-3 text-14 print:hidden">{label}</button>;
}

"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { kembalikanPermintaan, putusPermintaan } from "@/server/actions/permintaan";

export type BarisMinta = { id: string; branchId: string; sku: string; nama: string; qty: number; alasan: string; pembeli: string | null; pembeliHp: string | null; catatan: string | null; oleh: string; at: string; transferId: string | null; stok: Record<string, number> };
type Cabang = { id: string; label: string };

const ALASAN: Record<string, string> = { PEMBELI: "Pembeli menunggu", PAJANG: "Stok pajang", HABIS: "Stok habis" };
const tgl = (s: string) => new Date(s).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "short", timeStyle: "short" });

/** Antrian permintaan per cabang peminta: centang → buat transfer dari cabang asal / tandai perlu dibeli / batal. */
export function DaftarPermintaan({ list, cabang, status }: { list: BarisMinta[]; cabang: Cabang[]; status: string }) {
  const router = useRouter();
  const [pilih, setPilih] = useState<Set<string>>(new Set());
  const [alasan, setAlasan] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const label = (id: string) => cabang.find((c) => c.id === id)?.label ?? "?";
  const grup = [...new Set(list.map((r) => r.branchId))];
  const run = (f: () => Promise<{ ok: boolean; message: string }>) => start(async () => { const r = await f(); setMsg({ ok: r.ok, text: r.message }); setPilih(new Set()); router.refresh(); });

  if (!list.length) return <p className="rounded-lg border bg-card p-6 text-center text-14 text-muted-foreground">Tidak ada permintaan.</p>;
  return (
    <div className="space-y-4">
      {msg && <p className={`text-14 ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p>}
      {grup.map((b) => {
        const rows = list.filter((r) => r.branchId === b);
        const dipilih = rows.filter((r) => pilih.has(r.id));
        // Cabang asal yang bisa memenuhi semua barang terpilih (stok Accurate ≥ diminta).
        const asal = cabang.filter((c) => c.id !== b && dipilih.length && dipilih.every((r) => (r.stok[c.id] ?? 0) >= r.qty));
        return (
          <div key={b} className="rounded-lg border bg-card">
            <div className="flex flex-wrap items-center gap-2 border-b p-3">
              <p className="font-semibold">Untuk {label(b)}</p>
              <span className="text-12 text-muted-foreground">{rows.length} permintaan</span>
              {status === "DIMINTA" && dipilih.length > 0 && (
                <div className="ml-auto flex flex-wrap items-center gap-2 text-14">
                  {cabang.filter((c) => c.id !== b).map((c) => (
                    <Link key={c.id} href={`/wms/transfer/baru?dari=${c.id}&ke=${b}&minta=${dipilih.map((r) => r.id).join(",")}`}
                      className={`h-9 rounded-md px-3 py-1.5 font-medium ${asal.some((a) => a.id === c.id) ? "bg-primary text-primary-foreground" : "border"}`}>
                      Kirim dari {c.label}
                    </Link>
                  ))}
                  <button type="button" disabled={busy} onClick={() => run(() => putusPermintaan(dipilih.map((r) => r.id), "BELI"))} className="h-9 rounded-md border px-3">Perlu dibeli</button>
                  <input value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder="Alasan batal" aria-label="Alasan batal" className="h-9 w-36 rounded-md border bg-background px-2" />
                  <button type="button" disabled={busy || !alasan.trim()} onClick={() => run(() => putusPermintaan(dipilih.map((r) => r.id), "BATAL", alasan))} className="h-9 rounded-md border px-3 text-destructive disabled:opacity-50">Batal</button>
                </div>
              )}
            </div>
            <table className="w-full text-14">
              <thead><tr className="border-b text-left text-muted-foreground">
                {status === "DIMINTA" && <th className="w-10 p-3" />}
                <th className="p-3 font-normal">Barang</th><th className="p-3 text-right font-normal">Diminta</th>
                {cabang.filter((c) => c.id !== b).map((c) => <th key={c.id} className="p-3 text-right font-normal">Stok {c.label}</th>)}
                <th className="p-3 font-normal">Alasan</th><th className="p-3 font-normal">Oleh</th>
              </tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={`border-b last:border-b-0 ${r.alasan === "PEMBELI" ? "bg-warning/10" : ""}`}>
                    {status === "DIMINTA" && (
                      <td className="p-3"><input type="checkbox" aria-label={`Pilih ${r.nama}`} disabled={!!r.transferId} checked={pilih.has(r.id)} onChange={(e) => setPilih((s) => { const n = new Set(s); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n; })} /></td>
                    )}
                    <td className="p-3">{r.nama}<span className="block text-12 text-muted-foreground">{r.sku}{r.transferId ? " · sudah ada di draft transfer" : ""}</span></td>
                    <td className="p-3 text-right tabular-nums">{r.qty}</td>
                    {cabang.filter((c) => c.id !== b).map((c) => <td key={c.id} className={`p-3 text-right tabular-nums ${(r.stok[c.id] ?? 0) >= r.qty ? "" : "text-muted-foreground"}`}>{r.stok[c.id] ?? 0}</td>)}
                    <td className="p-3">{ALASAN[r.alasan] ?? r.alasan}{r.pembeli && <span className="block text-12 text-muted-foreground">{r.pembeli} · {r.pembeliHp}</span>}{r.catatan && <span className="block text-12 text-muted-foreground">{r.catatan}</span>}</td>
                    <td className="p-3 text-12">{r.oleh}<span className="block text-muted-foreground">{tgl(r.at)}</span>
                      {status === "BELI" && <button type="button" disabled={busy} onClick={() => run(() => kembalikanPermintaan(r.id))} className="mt-1 block text-primary underline">Kembalikan ke antrian</button>}
                      {r.transferId && status !== "DIMINTA" && <Link href={`/wms/transfer/${r.transferId}`} className="mt-1 block text-primary underline">Lihat transfer</Link>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

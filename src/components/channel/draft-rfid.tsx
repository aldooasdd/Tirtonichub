"use client";

import { useRef, useState } from "react";
import { bukaCabangTag, pairTags } from "@/server/actions/rfid";

type Varian = { label: string; sku: string; tags: number };

/** RFID di Draft produk: pilih varian (SKU) + cabang → sapu stiker, tiap tag langsung terpasang. Reader = keyboard (kode + Enter). */
export function DraftRfid({ varian }: { varian: Varian[]; cabang?: { id: string; label: string }[] }) {
  const [sku, setSku] = useState(varian[0]?.sku ?? "");
  // Cabang dibuka dengan password cabang (sama seperti Pasangkan Tag).
  const [branch, setBranch] = useState("");
  const [pin, setPin] = useState("");
  const [label, setLabel] = useState("");
  const [count, setCount] = useState<Record<string, number>>(() => Object.fromEntries(varian.map((v) => [v.sku, v.tags])));
  const [msg, setMsg] = useState("");
  const antre = useRef<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const flush = (target: string, cab: string) => {
    const epcs = antre.current.splice(0);
    if (!epcs.length) return;
    pairTags(epcs, target, cab, false, pin)
      .then((r) => {
        setCount((c) => ({ ...c, [target]: r.tagList.length }));
        setMsg(r.other.length ? `${r.other.length} tag sudah milik barang lain: ${r.other.map((o) => o.name).join(", ")}. Pakai stiker lain.` : "");
      })
      .catch(() => setMsg("Gagal menyimpan tag. Cek koneksi lalu sapu lagi."));
  };

  if (!varian.length) return <p className="text-14 text-muted-foreground">Isi SKU varian di atas lalu klik Simpan draft, baru RFID bisa dipasang.</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {varian.map((v) => (
          <button key={v.sku} type="button" onClick={() => { clearTimeout(timer.current); flush(sku, branch); setSku(v.sku); }} className={`rounded-md border px-3 py-1.5 text-14 ${sku === v.sku ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
            {v.label} · <span className="font-mono">{v.sku}</span> · {count[v.sku] ?? 0} tag
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {branch ? (
          <button type="button" onClick={() => { setBranch(""); setPin(""); }} className="h-10 rounded-md border px-3 text-14">Cabang: <b>{label}</b> · ganti</button>
        ) : (
          <input
            type="password"
            placeholder="Password cabang lalu Enter"
            aria-label="Password cabang"
            onKeyDown={async (e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              const v = e.currentTarget.value.trim();
              const r = await bukaCabangTag(v);
              if (!r.ok) return setMsg(r.message);
              setMsg(""); setPin(v); setBranch(r.id); setLabel(r.label);
            }}
            className="h-10 rounded-md border bg-background px-3 text-14"
          />
        )}
        <input
          inputMode="none"
          placeholder="Klik di sini lalu sapu stiker RFID"
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            const v = e.currentTarget.value.trim().toUpperCase();
            e.currentTarget.value = "";
            if (!/^[0-9A-F]{24,32}$/.test(v) || !sku || !branch) return;
            antre.current.push(v);
            clearTimeout(timer.current);
            const t = sku, b = branch;
            timer.current = setTimeout(() => flush(t, b), 300);
          }}
          className="h-10 min-w-60 flex-1 rounded-md border bg-background px-3 text-14"
        />
      </div>
      {msg && <p role="alert" className="text-14 text-destructive">{msg}</p>}
    </div>
  );
}

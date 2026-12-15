"use client";

const JAM = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MENIT = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));

/** Jam 24 jam WIB (00.00–23.55), pengganti <input type="time"> yang di HP bisa tampil AM/PM.
 *  value/onChange tetap "HH:MM"; kosong = "" (opsional). */
export function JamInput({ value, onChange, disabled, opsional, className = "" }: { value: string; onChange: (v: string) => void; disabled?: boolean; opsional?: boolean; className?: string }) {
  const [h = "", m = ""] = value ? value.split(":") : [];
  const menit = MENIT.includes(m) || !m ? MENIT : [...MENIT, m].sort(); // menit lama di luar kelipatan 5 tetap tampil
  const sel = "h-9 rounded-md border bg-background px-2 text-14 tabular-nums disabled:opacity-50";
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <select aria-label="Jam" disabled={disabled} value={h} onChange={(e) => onChange(e.target.value ? `${e.target.value}:${m || "00"}` : "")} className={sel}>
        {(opsional || !h) && <option value="">--</option>}
        {JAM.map((x) => <option key={x} value={x}>{x}</option>)}
      </select>
      <span>.</span>
      <select aria-label="Menit" disabled={disabled || !h} value={m} onChange={(e) => onChange(`${h}:${e.target.value}`)} className={sel}>
        {!h && <option value="">--</option>}
        {menit.map((x) => <option key={x} value={x}>{x}</option>)}
      </select>
      <span className="text-12 text-muted-foreground">WIB</span>
    </span>
  );
}

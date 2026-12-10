import { jalankanPosting } from "@/server/actions/akuntansi";
import { SUMBER, type Sumber } from "@/server/akuntansi-otomatis";
import { inputCls, tombolUtama } from "./ui";

/** Form bukukan transaksi Hub → jurnal. Dipakai Finance, Kasir, WMS (kuning). */
export function PostingForm({ dari, sampai, sumber, balik, cabang }: { dari: string; sampai: string; sumber: Sumber[]; balik: string; cabang?: string }) {
  return (
    <form action={jalankanPosting} className="space-y-3">
      <input type="hidden" name="balik" value={balik} />
      {cabang && <input type="hidden" name="cabang" value={cabang} />}
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {sumber.map((s) => (
          <label key={s} className="flex items-center gap-2 text-14">
            <input type="checkbox" name="sumber" value={s} defaultChecked />
            {SUMBER[s]}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-12 text-muted-foreground">Dari<input type="date" name="dari" defaultValue={dari} className={inputCls} /></label>
        <label className="flex flex-col gap-1 text-12 text-muted-foreground">Sampai<input type="date" name="sampai" defaultValue={sampai} className={inputCls} /></label>
        <button className={tombolUtama}>Bukukan</button>
      </div>
      <p className="text-13 text-muted-foreground">Aman diulang: jurnal yang sudah ada diperbarui, tidak dobel. Hanya transaksi yang sudah ACC yang dibukukan.</p>
    </form>
  );
}

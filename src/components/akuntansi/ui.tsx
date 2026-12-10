// Potongan UI halaman Akuntansi (uji coba). Server component kecuali disebut lain.
import Link from "next/link";
import { cn } from "@/lib/utils";

/** Rupiah dengan 2 desimal hanya bila ada pecahan; negatif dalam kurung (gaya laporan keuangan). */
export function rp(x: number) {
  const s = Math.abs(x).toLocaleString("id-ID", { maximumFractionDigits: 2 });
  return x < 0 ? `(${s})` : s;
}

export function Judul({ judul, ket, children }: { judul: string; ket?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-24 font-semibold">{judul}</h1>
        {ket && <p className="text-14 text-muted-foreground">{ket}</p>}
      </div>
      {children}
    </div>
  );
}

export function Pesan({ sp }: { sp: { ok?: string; err?: string } }) {
  if (!sp.ok && !sp.err) return null;
  return <div className={cn("rounded-lg border px-4 py-3 text-14", sp.err ? "border-red-500/30 bg-red-500/5 text-red-600 dark:text-red-400" : "border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400")}>{sp.err ?? sp.ok}</div>;
}

export function Kotak({ judul, children, className }: { judul?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-xl border bg-card p-4", className)}>
      {judul && <h2 className="mb-3 text-16 font-medium">{judul}</h2>}
      {children}
    </section>
  );
}

/** Tabel sederhana: kolom angka rata kanan (tabular-nums). */
export function Tabel({ kolom, angka = [], children }: { kolom: string[]; angka?: number[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-14">
        <thead>
          <tr className="border-b text-left text-12 text-muted-foreground">
            {kolom.map((k, i) => (
              <th key={k + i} className={cn("px-2 py-2 font-medium", angka.includes(i) && "text-right")}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody className="[&_td]:px-2 [&_td]:py-1.5 [&_tr]:border-b [&_tr:last-child]:border-0 [&_td.n]:text-right [&_td.n]:tabular-nums">{children}</tbody>
      </table>
    </div>
  );
}

export const inputCls = "h-9 rounded-md border bg-card px-2 text-14";
export const tombolCls = "h-9 rounded-md border bg-card px-3 text-14 font-medium transition-colors hover:bg-accent disabled:opacity-50";
export const tombolUtama = "h-9 rounded-md bg-foreground px-3 text-14 font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50";

/** Form periode GET (dari–sampai). */
export function Periode({ dari, sampai, extra }: { dari: string; sampai: string; extra?: React.ReactNode }) {
  return (
    <form method="get" className="flex flex-wrap items-end gap-2">
      {extra}
      <label className="flex flex-col gap-1 text-12 text-muted-foreground">
        Dari
        <input type="date" name="dari" defaultValue={dari} className={inputCls} />
      </label>
      <label className="flex flex-col gap-1 text-12 text-muted-foreground">
        Sampai
        <input type="date" name="sampai" defaultValue={sampai} className={inputCls} />
      </label>
      <button className={tombolCls}>Terapkan</button>
    </form>
  );
}

export function Belum() {
  return (
    <Kotak>
      <p className="text-14">Data Accurate belum diimpor.</p>
      <p className="mt-1 text-14 text-muted-foreground">
        Mulai dari <Link href="/akuntansi/impor" className="underline">Impor Accurate</Link>: daftar akun dan neraca percobaan.
      </p>
    </Kotak>
  );
}

/** Awal bulan ini (WIB) sebagai YYYY-MM-DD. */
export const awalBulan = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 8) + "01";

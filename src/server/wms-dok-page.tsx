import { prisma } from "@/server/db";
import { tokoGudang } from "@/server/pos-catalog";
import { userNames } from "@/server/user-names";
import { DOK } from "@/lib/wms";
import { DokForm } from "@/components/wms/dok";

const wib = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "short", timeStyle: "short" });
type It = { sku: string; nama: string; qty: number; rusak: number };

/** Halaman barang masuk / retur (dipakai /wms/terima & /wms/retur): form + riwayat. */
export async function DokPage({ jenis, judul, ket, tab }: { jenis: string[]; judul: string; ket: string; tab?: React.ReactNode }) {
  const [toko, list] = await Promise.all([tokoGudang(), prisma.wmsDok.findMany({ where: { jenis: { in: jenis } }, orderBy: { at: "desc" }, take: 100 })]);
  const nama = await userNames(list.map((x) => x.userId));
  const cab = new Map(toko.map((t) => [t.id, t.label]));
  const cabang = toko.filter((t) => t.keys.length).map((t) => ({ id: t.id, label: t.label }));
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-24 font-semibold">{judul}</h1>
        <p className="text-14 text-muted-foreground">{ket}</p>
      </div>
      {tab}
      {jenis.map((j) => (
        <section key={j} className="space-y-2">
          {jenis.length > 1 && <h2 className="text-18 font-semibold">{DOK[j].judul}</h2>}
          <DokForm jenis={j} cabang={cabang} />
        </section>
      ))}
      <h2 className="text-18 font-semibold">Riwayat</h2>
      <div className="divide-y rounded-lg border bg-card text-14">
        {!list.length && <p className="p-4 text-center text-muted-foreground">Belum ada.</p>}
        {list.map((x) => {
          const it = x.items as It[];
          return (
            <details key={x.id} className="p-3">
              <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                <b>{x.no}</b><span>{DOK[x.jenis]?.judul}</span><span className="text-muted-foreground">{cab.get(x.branchId)} · {x.pihak ?? "-"} · {x.ref ?? ""}</span>
                <span className="ml-auto text-12 text-muted-foreground">{it.reduce((n, i) => n + i.qty, 0)} pcs · {wib(x.at)} · {nama(x.userId)}</span>
              </summary>
              <ul className="mt-2 space-y-1 text-12">{it.map((i) => <li key={i.sku}>{i.nama} ({i.sku}) × {i.qty}{i.rusak ? `, rusak ${i.rusak}` : ""}</li>)}</ul>
              {x.catatan && <p className="mt-1 text-12 text-muted-foreground">{x.catatan}</p>}
            </details>
          );
        })}
      </div>
    </div>
  );
}

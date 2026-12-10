import Link from "next/link";
import { requireAk } from "@/server/auth/rbac";
import { saldoPer, hariIni, isTgl, cutoff } from "@/server/akuntansi";
import { neraca, KELOMPOK, TIPE_LABEL, type AkunSaldo } from "@/lib/akuntansi/aturan";
import { Judul, Kotak, Belum, rp, inputCls, tombolCls } from "@/components/akuntansi/ui";

function Bagian({ judul, akun, tanda, total }: { judul: string; akun: AkunSaldo[]; tanda: 1 | -1; total: number }) {
  const tipe = [...new Set(akun.map((a) => a.tipe))];
  return (
    <div>
      <h3 className="mb-1 text-14 font-medium">{judul}</h3>
      {tipe.map((t) => (
        <div key={t} className="mb-2">
          <p className="text-13 text-muted-foreground">{TIPE_LABEL[t] ?? t}</p>
          {akun.filter((a) => a.tipe === t).map((a) => (
            <div key={a.kode} className="flex justify-between gap-3 pl-3 text-14">
              <Link href={`/akuntansi/buku-besar?akun=${a.kode}`} className="hover:underline">{a.nama}</Link>
              <span className="tabular-nums">{rp(tanda * a.saldo)}</span>
            </div>
          ))}
        </div>
      ))}
      <div className="flex justify-between border-t pt-1 text-14 font-medium"><span>Total {judul.toLowerCase()}</span><span className="tabular-nums">{rp(total)}</span></div>
    </div>
  );
}

export default async function NeracaPage({ searchParams }: { searchParams: Promise<{ per?: string }> }) {
  await requireAk("finance");
  const sp = await searchParams;
  if (!(await cutoff())) return (<div className="space-y-5"><Judul judul="Neraca" /><Belum /></div>);
  const per = isTgl(sp.per) ? sp.per : hariIni();
  const akun = (await saldoPer(per)).filter((a) => Math.abs(a.saldo) >= 0.005);
  const nr = neraca(akun);
  const di = (g: readonly string[]) => akun.filter((a) => g.includes(a.tipe));
  return (
    <div className="space-y-5">
      <Judul judul="Neraca" ket={`Per ${per}`}>
        <form method="get" className="flex items-end gap-2">
          <input type="date" name="per" defaultValue={per} className={inputCls} />
          <button className={tombolCls}>Terapkan</button>
        </form>
      </Judul>
      {nr.selisih !== 0 && <Kotak><p className="text-14 text-red-600">Tidak seimbang: selisih Rp{rp(nr.selisih)}</p></Kotak>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Kotak><Bagian judul="Aset" akun={di(KELOMPOK.aset)} tanda={1} total={nr.aset} /></Kotak>
        <Kotak className="space-y-4">
          <Bagian judul="Kewajiban" akun={di(KELOMPOK.kewajiban)} tanda={-1} total={nr.kewajiban} />
          <Bagian judul="Ekuitas" akun={di(KELOMPOK.ekuitas)} tanda={-1} total={nr.ekuitas} />
          <div className="flex justify-between text-14"><span>Laba berjalan</span><span className="tabular-nums">{rp(nr.labaBerjalan)}</span></div>
          <div className="flex justify-between border-t pt-1 text-14 font-medium"><span>Total kewajiban & ekuitas</span><span className="tabular-nums">{rp(nr.kewajiban + nr.ekuitas + nr.labaBerjalan)}</span></div>
        </Kotak>
      </div>
    </div>
  );
}

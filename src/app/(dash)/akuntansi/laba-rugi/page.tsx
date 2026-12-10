import Link from "next/link";
import { requireAk } from "@/server/auth/rbac";
import { mutasiPeriode, hariIni, isTgl, cutoff } from "@/server/akuntansi";
import { labaRugi, KELOMPOK, type AkunSaldo } from "@/lib/akuntansi/aturan";
import { Judul, Kotak, Belum, Periode, rp, awalBulan } from "@/components/akuntansi/ui";

function Grup({ judul, akun, tanda }: { judul: string; akun: AkunSaldo[]; tanda: 1 | -1 }) {
  if (!akun.length) return null;
  return (
    <div className="mb-3">
      <p className="text-13 text-muted-foreground">{judul}</p>
      {akun.map((a) => (
        <div key={a.kode} className="flex justify-between gap-3 pl-3 text-14">
          <Link href={`/akuntansi/buku-besar?akun=${a.kode}`} className="hover:underline">{a.nama}</Link>
          <span className="tabular-nums">{rp(tanda * a.saldo)}</span>
        </div>
      ))}
    </div>
  );
}
const Total = ({ l, v, kuat }: { l: string; v: number; kuat?: boolean }) => (
  <div className={`mb-3 flex justify-between border-t pt-1 text-14 ${kuat ? "font-semibold" : "font-medium"}`}><span>{l}</span><span className="tabular-nums">{rp(v)}</span></div>
);

export default async function LabaRugiPage({ searchParams }: { searchParams: Promise<{ dari?: string; sampai?: string }> }) {
  await requireAk("finance");
  const sp = await searchParams;
  const c = await cutoff();
  if (!c) return (<div className="space-y-5"><Judul judul="Laba Rugi" /><Belum /></div>);
  const dari = isTgl(sp.dari) ? sp.dari : awalBulan();
  const sampai = isTgl(sp.sampai) ? sp.sampai : hariIni();
  const akun = (await mutasiPeriode(dari, sampai)).filter((a) => Math.abs(a.saldo) >= 0.005);
  const lr = labaRugi(akun);
  const di = (g: readonly string[]) => akun.filter((a) => g.includes(a.tipe));
  return (
    <div className="space-y-5">
      <Judul judul="Laba Rugi" ket={`${dari} s/d ${sampai}${dari <= c ? `. Transaksi s/d ${c} ada di Accurate, tidak ikut di sini` : ""}`}>
        <Periode dari={dari} sampai={sampai} />
      </Judul>
      <Kotak className="max-w-2xl">
        <Grup judul="Pendapatan" akun={di(KELOMPOK.pendapatan)} tanda={-1} />
        <Total l="Total pendapatan" v={lr.pendapatan} />
        <Grup judul="Beban pokok penjualan" akun={di(KELOMPOK.hpp)} tanda={1} />
        <Total l="Laba kotor" v={lr.kotor} />
        <Grup judul="Beban operasional" akun={di(KELOMPOK.beban)} tanda={1} />
        <Total l="Laba usaha" v={lr.usaha} />
        <Grup judul="Pendapatan lain" akun={di(KELOMPOK.pendapatanLain)} tanda={-1} />
        <Grup judul="Beban lain" akun={di(KELOMPOK.bebanLain)} tanda={1} />
        <Total l="Laba bersih" v={lr.bersih} kuat />
      </Kotak>
    </div>
  );
}

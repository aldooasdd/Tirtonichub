import Link from "next/link";
import { requireAk } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { akunPilihan, saldoPer, hariIni, isTgl, awalHari, akhirHari, mulaiBuku, n, tglWib, cutoff } from "@/server/akuntansi";
import { Judul, Kotak, Tabel, Belum, Periode, rp, inputCls, awalBulan } from "@/components/akuntansi/ui";

export default async function BukuBesarPage({ searchParams }: { searchParams: Promise<{ akun?: string; dari?: string; sampai?: string }> }) {
  await requireAk("finance");
  const sp = await searchParams;
  if (!(await cutoff())) return (<div className="space-y-5"><Judul judul="Buku Besar" /><Belum /></div>);
  const pilihan = await akunPilihan();
  const kode = sp.akun && pilihan.some((a) => a.kode === sp.akun) ? sp.akun : pilihan.find((a) => a.tipe === "BANK")?.kode ?? pilihan[0]?.kode;
  const dari = isTgl(sp.dari) ? sp.dari : awalBulan();
  const sampai = isTgl(sp.sampai) ? sp.sampai : hariIni();
  const mulai = await mulaiBuku();
  const d = awalHari(dari);
  const sebelum = new Date(d.getTime() - 1);
  const [awal, rows] = await Promise.all([
    saldoPer(tglWib(sebelum)).then((s) => s.find((a) => a.kode === kode)?.saldo ?? 0),
    prisma.akJurnalBaris.findMany({
      where: { akun: kode, jurnal: { tanggal: { gte: mulai && mulai > d ? mulai : d, lte: akhirHari(sampai) } } },
      include: { jurnal: { select: { id: true, no: true, tanggal: true, ket: true, sumber: true } } },
      orderBy: [{ jurnal: { tanggal: "asc" } }, { jurnal: { no: "asc" } }],
    }),
  ]);
  const saldoJalan: number[] = [];
  rows.reduce((s, r, i) => (saldoJalan[i] = s + n(r.debit) - n(r.kredit)), awal);
  const akun = pilihan.find((a) => a.kode === kode);
  return (
    <div className="space-y-5">
      <Judul judul="Buku Besar" ket={akun ? `${akun.kode} ${akun.nama}` : ""}>
        <Periode dari={dari} sampai={sampai} extra={
          <label className="flex flex-col gap-1 text-12 text-muted-foreground">
            Akun
            <select name="akun" defaultValue={kode} className={`${inputCls} w-72`}>
              {pilihan.map((a) => <option key={a.kode} value={a.kode}>{a.kode} {a.nama}</option>)}
            </select>
          </label>
        } />
      </Judul>
      <Kotak>
        <Tabel kolom={["Tanggal", "No", "Keterangan", "Debit", "Kredit", "Saldo"]} angka={[3, 4, 5]}>
          <tr><td colSpan={5} className="text-muted-foreground">Saldo awal</td><td className="n">{rp(awal)}</td></tr>
          {rows.map((r, i) => {
            return (
              <tr key={r.id}>
                <td className="whitespace-nowrap tabular-nums">{tglWib(r.jurnal.tanggal)}</td>
                <td className="whitespace-nowrap"><Link href={`/akuntansi/jurnal?no=${r.jurnal.no}`} className="hover:underline">{r.jurnal.no}</Link></td>
                <td>{r.jurnal.ket}{r.ket ? ` · ${r.ket}` : ""}</td>
                <td className="n">{n(r.debit) ? rp(n(r.debit)) : ""}</td>
                <td className="n">{n(r.kredit) ? rp(n(r.kredit)) : ""}</td>
                <td className="n">{rp(saldoJalan[i])}</td>
              </tr>
            );
          })}
        </Tabel>
      </Kotak>
    </div>
  );
}

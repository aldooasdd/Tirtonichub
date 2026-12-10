import Link from "next/link";
import { requireAk } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { akunPilihan, hariIni, isTgl, awalHari, akhirHari, n, tglWib, cutoff } from "@/server/akuntansi";
import { hapusJurnal } from "@/server/actions/akuntansi";
import { JurnalForm } from "@/components/akuntansi/jurnal-form";
import { Judul, Pesan, Kotak, Belum, Periode, rp, awalBulan, inputCls } from "@/components/akuntansi/ui";

const SUMBER: Record<string, string> = { MANUAL: "Manual", JUAL: "Penjualan", BELI: "Pengeluaran", SETOR: "Setor tunai", MP_FEE: "Potongan MP", MP_CAIR: "Dana MP cair", TERIMA: "Barang masuk", FAKTUR_BELI: "Faktur beli", FAKTUR_JUAL: "Faktur jual", BAYAR: "Pembayaran", PENYUSUTAN: "Penyusutan" };

export default async function JurnalPage({ searchParams }: { searchParams: Promise<{ dari?: string; sampai?: string; sumber?: string; no?: string; ok?: string; err?: string }> }) {
  await requireAk("finance");
  const sp = await searchParams;
  if (!(await cutoff())) return (<div className="space-y-5"><Judul judul="Jurnal" /><Belum /></div>);
  const dari = isTgl(sp.dari) ? sp.dari : awalBulan();
  const sampai = isTgl(sp.sampai) ? sp.sampai : hariIni();
  const sumber = sp.sumber && sp.sumber in SUMBER ? sp.sumber : undefined;
  const [akun, jurnal] = await Promise.all([
    akunPilihan(),
    prisma.akJurnal.findMany({
      where: sp.no ? { no: sp.no } : { tanggal: { gte: awalHari(dari), lte: akhirHari(sampai) }, ...(sumber ? { sumber } : {}) },
      include: { baris: { include: { akunRef: { select: { nama: true } } }, orderBy: { debit: "desc" } } },
      orderBy: [{ tanggal: "desc" }, { no: "desc" }],
      take: 300,
    }),
  ]);
  return (
    <div className="space-y-5">
      <Judul judul="Jurnal" ket={sp.no ? `Nomor ${sp.no}` : `${jurnal.length}${jurnal.length === 300 ? "+" : ""} jurnal ${dari} s/d ${sampai}`}>
        <Periode dari={dari} sampai={sampai} extra={
          <label className="flex flex-col gap-1 text-12 text-muted-foreground">
            Sumber
            <select name="sumber" defaultValue={sumber ?? ""} className={inputCls}>
              <option value="">Semua</option>
              {Object.entries(SUMBER).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        } />
      </Judul>
      <Pesan sp={sp} />
      <Kotak judul="Jurnal umum baru">
        <JurnalForm akun={akun} hari={hariIni()} />
      </Kotak>
      <div className="space-y-3">
        {jurnal.map((j) => (
          <Kotak key={j.id}>
            <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-14">
              <span className="font-medium">{j.no}</span>
              <span className="tabular-nums text-muted-foreground">{tglWib(j.tanggal)}</span>
              <span className="text-12 text-muted-foreground">{SUMBER[j.sumber] ?? j.sumber}</span>
              <span className="flex-1">{j.ket}</span>
              {!["FAKTUR_BELI", "FAKTUR_JUAL", "BAYAR"].includes(j.sumber) && (
                <form action={hapusJurnal}>
                  <input type="hidden" name="id" value={j.id} />
                  <button className="text-12 text-muted-foreground hover:text-red-600">Hapus</button>
                </form>
              )}
            </div>
            <table className="w-full text-14">
              <tbody>
                {j.baris.map((b) => (
                  <tr key={b.id}>
                    <td className="w-24 tabular-nums text-muted-foreground"><Link href={`/akuntansi/buku-besar?akun=${b.akun}&dari=${tglWib(j.tanggal)}&sampai=${tglWib(j.tanggal)}`} className="hover:underline">{b.akun}</Link></td>
                    <td className={n(b.kredit) ? "pl-6" : ""}>{b.akunRef.nama}{b.ket ? <span className="text-muted-foreground"> · {b.ket}</span> : null}</td>
                    <td className="w-36 text-right tabular-nums">{n(b.debit) ? rp(n(b.debit)) : ""}</td>
                    <td className="w-36 text-right tabular-nums">{n(b.kredit) ? rp(n(b.kredit)) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Kotak>
        ))}
      </div>
    </div>
  );
}

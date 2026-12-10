import { prisma } from "@/server/db";
import { akunPilihan, petaSemua, hariIni, n, tglWib, cutoff } from "@/server/akuntansi";
import { buatFaktur, bayarFaktur, hapusFaktur } from "@/server/actions/akuntansi";
import { Judul, Pesan, Kotak, Tabel, Belum, rp, inputCls, tombolCls, tombolUtama } from "./ui";

/** Halaman Utang (BELI) / Piutang (JUAL): faktur, sisa, umur, pembayaran. */
export async function FakturHalaman({ jenis, sp }: { jenis: "BELI" | "JUAL"; sp: { ok?: string; err?: string; semua?: string } }) {
  if (!(await cutoff())) return (<div className="space-y-5"><Judul judul={jenis === "BELI" ? "Utang" : "Piutang"} /><Belum /></div>);
  const beli = jenis === "BELI";
  const [faktur, akun, peta, pemasok] = await Promise.all([
    prisma.akFaktur.findMany({ where: { jenis }, include: { bayar: { orderBy: { tanggal: "asc" } } }, orderBy: [{ tanggal: "asc" }, { no: "asc" }] }),
    akunPilihan(),
    petaSemua(),
    beli ? prisma.akPemasok.findMany({ select: { nama: true }, orderBy: { nama: "asc" } }) : Promise.resolve([]),
  ]);
  const hari = hariIni();
  const now = new Date(`${hari}T00:00:00+07:00`).getTime();
  const rows = faktur.map((f) => {
    const dibayar = f.bayar.reduce((s, b) => s + n(b.jumlah), 0);
    const sisa = Math.round(((f.awal ? n(f.sisaAwal) : n(f.total)) - dibayar) * 100) / 100;
    return { ...f, dibayar, sisa, umur: Math.floor((now - (f.jatuhTempo ?? f.tanggal).getTime()) / 86400_000) };
  });
  const tampil = sp.semua ? rows : rows.filter((r) => r.sisa !== 0);
  const total = rows.reduce((s, r) => s + r.sisa, 0);
  const kas = akun.filter((a) => a.tipe === "BANK");
  const lawan = beli ? akun.filter((a) => ["INTR", "EXPS", "OEXP", "OCAS", "FASS", "OCLY"].includes(a.tipe)) : akun.filter((a) => ["REVE", "OINC"].includes(a.tipe));
  const lawanBawaan = beli ? peta.get("belumtagih") : peta.get("penjualan");
  return (
    <div className="space-y-5">
      <Judul judul={beli ? "Utang" : "Piutang"} ket={`Sisa ${beli ? "utang ke pemasok" : "piutang pelanggan"}: Rp${rp(total)} dari ${rows.filter((r) => r.sisa !== 0).length} faktur`}>
        <a href={sp.semua ? "?" : "?semua=1"} className={tombolCls + " inline-flex items-center"}>{sp.semua ? "Belum lunas saja" : "Tampilkan yang lunas"}</a>
      </Judul>
      <Pesan sp={sp} />
      <Kotak judul={beli ? "Faktur pembelian baru" : "Faktur penjualan baru"}>
        <form action={buatFaktur} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="jenis" value={jenis} />
          <input name="no" placeholder="No. faktur" className={`${inputCls} w-40`} required />
          <input name="pihak" list="ak-pihak" placeholder={beli ? "Pemasok" : "Pelanggan"} className={`${inputCls} w-56`} required />
          <datalist id="ak-pihak">{pemasok.map((p) => <option key={p.nama} value={p.nama} />)}</datalist>
          <label className="flex flex-col gap-1 text-12 text-muted-foreground">Tanggal<input type="date" name="tanggal" defaultValue={hari} className={inputCls} required /></label>
          <label className="flex flex-col gap-1 text-12 text-muted-foreground">Jatuh tempo<input type="date" name="jatuhTempo" className={inputCls} /></label>
          <input name="dpp" inputMode="decimal" placeholder="Nilai sebelum PPN" className={`${inputCls} w-40 text-right`} required />
          <input name="ppn" inputMode="decimal" placeholder="PPN" className={`${inputCls} w-28 text-right`} />
          <select name="akunLawan" defaultValue={lawanBawaan ?? ""} className={`${inputCls} w-64`} required>
            <option value="" disabled>{beli ? "Akun debit" : "Akun pendapatan"}</option>
            {lawan.map((a) => <option key={a.kode} value={a.kode}>{a.kode} {a.nama}</option>)}
          </select>
          <input name="ket" placeholder="Catatan" className={`${inputCls} w-48`} />
          <button className={tombolUtama}>Simpan</button>
        </form>
        {beli && <p className="mt-2 text-13 text-muted-foreground">Barang dari nota Purchasing yang sudah lolos QC tercatat di Utang Pembelian Belum Ditagih. Saat faktur pemasok datang, pakai akun itu sebagai akun debit.</p>}
      </Kotak>
      <Kotak>
        <Tabel kolom={["No", beli ? "Pemasok" : "Pelanggan", "Tanggal", "Jatuh tempo", "Total", "Dibayar", "Sisa", "Umur", ""]} angka={[4, 5, 6, 7]}>
          {tampil.map((f) => (
            <tr key={f.id} className="align-top">
              <td className="whitespace-nowrap">{f.no}{f.awal && <span className="ml-1 text-12 text-muted-foreground">saldo awal</span>}</td>
              <td>{f.pihak}</td>
              <td className="whitespace-nowrap tabular-nums">{tglWib(f.tanggal)}</td>
              <td className="whitespace-nowrap tabular-nums">{f.jatuhTempo ? tglWib(f.jatuhTempo) : "-"}</td>
              <td className="n">{rp(n(f.total))}</td>
              <td className="n">{f.awal ? rp(n(f.total) - n(f.sisaAwal) + f.dibayar) : rp(f.dibayar)}</td>
              <td className="n font-medium">{rp(f.sisa)}</td>
              <td className={`n ${f.sisa > 0 && f.umur > 0 ? "text-red-600" : "text-muted-foreground"}`}>{f.sisa > 0 && f.umur > 0 ? `${f.umur} hr` : "-"}</td>
              <td>
                {f.sisa > 0 && (
                  <form action={bayarFaktur} className="flex flex-wrap gap-1">
                    <input type="hidden" name="fakturId" value={f.id} />
                    <input type="date" name="tanggal" defaultValue={hari} className={`${inputCls} h-8 w-36`} />
                    <input name="jumlah" inputMode="decimal" defaultValue={f.sisa} className={`${inputCls} h-8 w-32 text-right`} />
                    <select name="akunKas" className={`${inputCls} h-8 w-44`} required defaultValue="">
                      <option value="" disabled>Kas/bank</option>
                      {kas.map((a) => <option key={a.kode} value={a.kode}>{a.nama}</option>)}
                    </select>
                    <button className={`${tombolCls} h-8`}>{beli ? "Bayar" : "Terima"}</button>
                  </form>
                )}
                {!f.awal && (
                  <form action={hapusFaktur} className="mt-1">
                    <input type="hidden" name="id" value={f.id} />
                    <button className="text-12 text-muted-foreground hover:text-red-600">Hapus faktur</button>
                  </form>
                )}
              </td>
            </tr>
          ))}
        </Tabel>
      </Kotak>
    </div>
  );
}

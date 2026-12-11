import Link from "next/link";
import { requireAk } from "@/server/auth/rbac";
import { saldoPer, hariIni, cutoff } from "@/server/akuntansi";
import { tambahAkun, ubahAkun, hapusAkun } from "@/server/actions/akuntansi";
import { TIPE_LABEL } from "@/lib/akuntansi/aturan";
import { Judul, Pesan, Kotak, Tabel, Belum, rp, inputCls, tombolCls, tombolUtama } from "@/components/akuntansi/ui";

export default async function AkunPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; ubah?: string }> }) {
  await requireAk("finance");
  const sp = await searchParams;
  const c = await cutoff();
  const akun = await saldoPer(hariIni());
  if (!akun.length) return (<div className="space-y-5"><Judul judul="Daftar Akun" /><Belum /></div>);
  const induk = new Set(akun.map((a) => a.induk).filter(Boolean));
  const e = sp.ubah ? akun.find((a) => a.kode === sp.ubah) : null;
  const pilihInduk = (bukan?: string) => akun.filter((a) => (induk.has(a.kode) || !a.induk) && a.kode !== bukan);
  return (
    <div className="space-y-5">
      <Judul judul="Daftar Akun" ket={`${akun.length} akun. Saldo awal per ${c ?? "-"}, saldo kini termasuk jurnal Hub.`} />
      <Pesan sp={sp} />
      <Kotak judul="Tambah akun">
        <form action={tambahAkun} className="flex flex-wrap items-end gap-2">
          <input name="kode" placeholder="Kode" className={`${inputCls} w-28`} required />
          <input name="nama" placeholder="Nama akun" className={`${inputCls} w-64`} required />
          <select name="tipe" className={inputCls} required defaultValue="">
            <option value="" disabled>Tipe</option>
            {Object.entries(TIPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select name="induk" className={`${inputCls} w-56`} defaultValue="">
            <option value="">Tanpa induk</option>
            {pilihInduk().map((a) => <option key={a.kode} value={a.kode}>{a.kode} {a.nama}</option>)}
          </select>
          <button className={tombolCls}>Tambah</button>
        </form>
      </Kotak>
      {e && (
        <Kotak judul={`Ubah akun ${e.kode}`}>
          <form action={ubahAkun} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="kode" value={e.kode} />
            <input name="nama" defaultValue={e.nama} className={`${inputCls} w-64`} required />
            <select name="tipe" className={inputCls} required defaultValue={e.tipe}>
              {Object.entries(TIPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select name="induk" className={`${inputCls} w-56`} defaultValue={e.induk ?? ""}>
              <option value="">Tanpa induk</option>
              {pilihInduk(e.kode).map((a) => <option key={a.kode} value={a.kode}>{a.kode} {a.nama}</option>)}
            </select>
            <label className="flex h-9 items-center gap-2 text-14"><input type="checkbox" name="aktif" defaultChecked={e.aktif} /> Aktif</label>
            <button className={tombolUtama}>Simpan</button>
            <button formAction={hapusAkun} className={`${tombolCls} text-red-600`}>Hapus</button>
            <Link href="/akuntansi/akun" className={`${tombolCls} inline-flex items-center`}>Batal</Link>
          </form>
          <p className="mt-2 text-13 text-muted-foreground">Kode tidak bisa diubah. Akun yang sudah dipakai jurnal, punya saldo awal, sub-akun, atau ada di peta tidak bisa dihapus: nonaktifkan supaya tidak muncul di pilihan.</p>
        </Kotak>
      )}
      <Kotak>
        <Tabel kolom={["Kode", "Nama", "Tipe", "Saldo awal", "Saldo kini", ""]} angka={[3, 4]}>
          {akun.map((a) => (
            <tr key={a.kode} className={`${induk.has(a.kode) ? "font-medium" : ""} ${a.aktif ? "" : "opacity-50"}`}>
              <td className="tabular-nums text-muted-foreground">{a.kode}</td>
              <td className={a.induk ? "pl-6" : ""}>{induk.has(a.kode) ? a.nama : <Link href={`/akuntansi/buku-besar?akun=${a.kode}`} className="hover:underline">{a.nama}</Link>}</td>
              <td className="text-muted-foreground">{TIPE_LABEL[a.tipe] ?? a.tipe}</td>
              <td className="n">{induk.has(a.kode) ? "" : rp(a.saldoAwal)}</td>
              <td className="n">{induk.has(a.kode) ? "" : rp(a.saldo)}</td>
              <td className="text-right"><Link href={`/akuntansi/akun?ubah=${a.kode}`} className="text-13 text-muted-foreground hover:underline">{a.aktif ? "Ubah" : "Nonaktif · ubah"}</Link></td>
            </tr>
          ))}
        </Tabel>
      </Kotak>
    </div>
  );
}

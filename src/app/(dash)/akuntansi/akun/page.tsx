import Link from "next/link";
import { requireAk } from "@/server/auth/rbac";
import { saldoPer, hariIni, cutoff } from "@/server/akuntansi";
import { tambahAkun } from "@/server/actions/akuntansi";
import { TIPE_LABEL } from "@/lib/akuntansi/aturan";
import { Judul, Pesan, Kotak, Tabel, Belum, rp, inputCls, tombolCls } from "@/components/akuntansi/ui";

export default async function AkunPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAk("finance");
  const sp = await searchParams;
  const c = await cutoff();
  const akun = await saldoPer(hariIni());
  if (!akun.length) return (<div className="space-y-5"><Judul judul="Daftar Akun" /><Belum /></div>);
  const induk = new Set(akun.map((a) => a.induk).filter(Boolean));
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
            {akun.filter((a) => induk.has(a.kode) || !a.induk).map((a) => <option key={a.kode} value={a.kode}>{a.kode} {a.nama}</option>)}
          </select>
          <button className={tombolCls}>Tambah</button>
        </form>
      </Kotak>
      <Kotak>
        <Tabel kolom={["Kode", "Nama", "Tipe", "Saldo awal", "Saldo kini"]} angka={[3, 4]}>
          {akun.map((a) => (
            <tr key={a.kode} className={induk.has(a.kode) ? "font-medium" : ""}>
              <td className="tabular-nums text-muted-foreground">{a.kode}</td>
              <td className={a.induk ? "pl-6" : ""}>{induk.has(a.kode) ? a.nama : <Link href={`/akuntansi/buku-besar?akun=${a.kode}`} className="hover:underline">{a.nama}</Link>}</td>
              <td className="text-muted-foreground">{TIPE_LABEL[a.tipe] ?? a.tipe}</td>
              <td className="n">{induk.has(a.kode) ? "" : rp(a.saldoAwal)}</td>
              <td className="n">{induk.has(a.kode) ? "" : rp(a.saldo)}</td>
            </tr>
          ))}
        </Tabel>
      </Kotak>
    </div>
  );
}

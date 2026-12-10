import { requireAk } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { akunPilihan, cutoff, hariIni, n, tglWib } from "@/server/akuntansi";
import { transaksiKas } from "@/server/actions/akuntansi";
import { KAS_JENIS } from "@/lib/akuntansi/aturan";
import { Judul, Pesan, Kotak, Tabel, Belum, rp, inputCls, tombolUtama } from "@/components/akuntansi/ui";

export default async function KasPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAk("finance");
  const sp = await searchParams;
  if (!(await cutoff())) return (<div className="space-y-5"><Judul judul="Kas & Bank" /><Belum /></div>);
  const [akun, riwayat] = await Promise.all([
    akunPilihan(),
    prisma.akJurnal.findMany({ where: { sumber: "KAS" }, orderBy: { tanggal: "desc" }, take: 50, include: { baris: true } }),
  ]);
  const kas = akun.filter((a) => a.tipe === "BANK");
  return (
    <div className="space-y-5">
      <Judul judul="Kas & Bank" ket="Transaksi uang yang tidak lewat kasir, Input Pembelian, atau marketplace. Penyesuaian lain pakai Jurnal manual." />
      <Pesan sp={sp} />
      <Kotak judul="Catat transaksi">
        <form action={transaksiKas} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="grid gap-1 text-13"><span className="text-muted-foreground">Jenis</span>
            <select name="jenis" required className={inputCls}>{Object.entries(KAS_JENIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          <label className="grid gap-1 text-13"><span className="text-muted-foreground">Tanggal</span><input type="date" name="tanggal" required defaultValue={hariIni()} className={inputCls} /></label>
          <label className="grid gap-1 text-13"><span className="text-muted-foreground">Jumlah (Rp)</span><input name="jumlah" required inputMode="numeric" className={inputCls} /></label>
          <label className="grid gap-1 text-13"><span className="text-muted-foreground">Rekening / kas yang dipakai</span>
            <select name="kas" required defaultValue="" className={inputCls}><option value="">Pilih</option>{kas.map((a) => <option key={a.kode} value={a.kode}>{a.kode} {a.nama}</option>)}</select>
          </label>
          <label className="grid gap-1 text-13"><span className="text-muted-foreground">Rekening tujuan (transfer) / akun lawan (uang masuk/keluar lain)</span>
            <select name="ke" defaultValue="" className={inputCls}><option value="">-</option>{akun.map((a) => <option key={a.kode} value={a.kode}>{a.kode} {a.nama}</option>)}</select>
          </label>
          <label className="grid gap-1 text-13"><span className="text-muted-foreground">Biaya admin transfer (Rp)</span><input name="biaya" inputMode="numeric" placeholder="0" className={inputCls} /></label>
          <label className="grid gap-1 text-13 sm:col-span-2"><span className="text-muted-foreground">Keterangan</span><input name="ket" placeholder="mis. DP raket a.n. Budi / refund pesanan #123" className={inputCls} /></label>
          <div className="flex items-end"><button className={tombolUtama}>Bukukan</button></div>
        </form>
        <p className="mt-2 text-13 text-muted-foreground">DP masuk ke Uang Muka Penjualan. Saat pelunasan, nota kasir dicatat penuh; lalu catat &quot;Uang muka dipakai&quot; sebesar DP dengan rekening yang sama seperti di nota.</p>
      </Kotak>
      <Kotak judul="Terakhir dicatat">
        <Tabel kolom={["Tanggal", "No", "Keterangan", "Jumlah"]} angka={[3]}>
          {riwayat.map((j) => (
            <tr key={j.id}>
              <td className="whitespace-nowrap tabular-nums">{tglWib(j.tanggal)}</td>
              <td className="whitespace-nowrap text-muted-foreground">{j.no}</td>
              <td>{j.ket}</td>
              <td className="n">{rp(j.baris.reduce((s, b) => s + n(b.debit), 0))}</td>
            </tr>
          ))}
        </Tabel>
      </Kotak>
    </div>
  );
}

import { requireAk } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { cutoff, hariIni, n, tglWib, akunPilihan } from "@/server/akuntansi";
import { bukukanPenyusutan, bukukanTertinggal, tambahAset } from "@/server/actions/akuntansi";
import { akumulasi, susutBulanan } from "@/lib/akuntansi/aturan";
import { Judul, Pesan, Kotak, Tabel, Belum, rp, inputCls, tombolCls, tombolUtama } from "@/components/akuntansi/ui";

export default async function AsetPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAk("finance");
  const sp = await searchParams;
  const c = await cutoff();
  if (!c) return (<div className="space-y-5"><Judul judul="Aset Tetap" /><Belum /></div>);
  const [aset, sudah, akun] = await Promise.all([
    prisma.akAset.findMany({ where: { aktif: true }, orderBy: [{ kategori: "asc" }, { tglPakai: "asc" }] }),
    prisma.akJurnal.findMany({ where: { sumber: "PENYUSUTAN" }, select: { refId: true }, orderBy: { refId: "asc" } }),
    akunPilihan(),
  ]);
  const pilih = (name: string, label: string, saring: (a: { kode: string; tipe: string }) => boolean, wajib = true) => (
    <label className="grid gap-1 text-13">
      <span className="text-muted-foreground">{label}</span>
      <select name={name} required={wajib} defaultValue="" className={inputCls}>
        <option value="">{wajib ? "Pilih akun" : "Tidak ada (langsung kurangi akun aset)"}</option>
        {akun.filter(saring).map((a) => <option key={a.kode} value={a.kode}>{a.kode} {a.nama}</option>)}
      </select>
    </label>
  );
  const hari = hariIni();
  const per = new Date(`${hari}T00:00:00Z`);
  const cut = new Date(`${c}T00:00:00Z`);
  const akhirSebelum = new Date(Date.UTC(cut.getUTCFullYear(), cut.getUTCMonth(), 0));
  const x = aset.map((a) => {
    const v = { harga: n(a.harga), nilaiSisa: n(a.nilaiSisa), umurBulan: a.umurBulan, tglPakai: a.tglPakai };
    return { ...a, ...v, bulanan: susutBulanan(v), akum: akumulasi(v, per), tertinggal: akumulasi(v, akhirSebelum) };
  });
  const sum = (k: "harga" | "akum" | "bulanan" | "tertinggal") => x.reduce((s, a) => s + a[k], 0);
  const sudahTertinggal = sudah.some((s) => s.refId === "tertinggal");
  const bulanIni = hari.slice(0, 7);
  return (
    <div className="space-y-5">
      <Judul judul="Aset Tetap" ket={`${x.length} aset · nilai perolehan Rp${rp(sum("harga"))} · susut Rp${rp(sum("bulanan"))}/bulan (garis lurus)`} />
      <Pesan sp={sp} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Kotak judul="Bukukan penyusutan bulanan">
          <form action={bukukanPenyusutan} className="flex items-end gap-2">
            <input type="month" name="bulan" defaultValue={bulanIni} className={inputCls} />
            <button className={tombolCls}>Bukukan</button>
          </form>
          <p className="mt-2 text-13 text-muted-foreground">Sudah dibukukan: {sudah.filter((s) => s.refId !== "tertinggal").map((s) => s.refId).join(", ") || "belum ada"}. Membukukan ulang bulan yang sama mengganti jurnalnya.</p>
        </Kotak>
        <Kotak judul="Penyusutan tertinggal">
          <p className="text-14">Akumulasi penyusutan di Accurate masih kosong: penyusutan belum pernah dibukukan. Sampai {tglWib(new Date(akhirSebelum.getTime() + 12 * 3600_000))} seharusnya Rp{rp(sum("tertinggal"))}.</p>
          {sudahTertinggal ? <p className="mt-2 text-13 text-muted-foreground">Sudah dibukukan.</p> : (
            <form action={bukukanTertinggal} className="mt-3">
              <button className={tombolCls}>Bukukan sekaligus</button>
            </form>
          )}
          <p className="mt-2 text-13 text-muted-foreground">Keputusan Finance: bisa dibukukan sekaligus, atau dibiarkan dan mulai dari bulan ini saja.</p>
        </Kotak>
      </div>
      <Kotak judul="Tambah aset, software/website, atau biaya dibayar dimuka">
        <form action={tambahAset} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1 text-13 sm:col-span-2"><span className="text-muted-foreground">Nama</span><input name="nama" required placeholder="mis. Sewa ruko Solo 2027 / Laptop admin" className={inputCls} /></label>
          <label className="grid gap-1 text-13"><span className="text-muted-foreground">Kategori</span><input name="kategori" placeholder="Peralatan komputer / Sewa" className={inputCls} /></label>
          <label className="grid gap-1 text-13"><span className="text-muted-foreground">Mulai pakai</span><input type="date" name="tglPakai" required defaultValue={hari} className={inputCls} /></label>
          <label className="grid gap-1 text-13"><span className="text-muted-foreground">Nilai (Rp)</span><input name="harga" required inputMode="numeric" className={inputCls} /></label>
          <label className="grid gap-1 text-13"><span className="text-muted-foreground">Umur / masa manfaat (bulan)</span><input name="umurBulan" required inputMode="numeric" placeholder="12" className={inputCls} /></label>
          {pilih("akunAset", "Akun aset / dibayar dimuka", (a) => ["FASS", "OCAS"].includes(a.tipe))}
          {pilih("akunAkum", "Akun akumulasi", (a) => a.tipe === "DEPR", false)}
          {pilih("akunBeban", "Akun beban penyusutan / sewa", (a) => ["EXPS", "OEXP"].includes(a.tipe))}
          {pilih("bayar", "Dibayar dari", (a) => ["BANK", "APAY", "OCLY"].includes(a.tipe))}
          <div className="flex items-end"><button className={tombolUtama}>Simpan</button></div>
        </form>
        <p className="mt-2 text-13 text-muted-foreground">Sewa dibayar dimuka & software/website: kosongkan akun akumulasi, nilainya berkurang tiap bulan langsung dari akun asetnya. Penyusutan dan amortisasi bulan lalu dibukukan otomatis tiap malam.</p>
      </Kotak>
      <Kotak>
        <Tabel kolom={["Kode", "Nama", "Cabang", "Mulai pakai", "Umur", "Perolehan", "Susut/bln", "Akumulasi", "Nilai buku"]} angka={[4, 5, 6, 7, 8]}>
          {x.map((a) => (
            <tr key={a.id}>
              <td className="whitespace-nowrap text-12 text-muted-foreground">{a.kode}</td>
              <td>{a.nama}{a.qty > 1 ? ` (${a.qty})` : ""}</td>
              <td className="text-muted-foreground">{(a.cabang ?? "").replace(/^Tirtonic\s+(Cabang\s+)?/i, "")}</td>
              <td className="whitespace-nowrap tabular-nums">{a.tglPakai.toISOString().slice(0, 10)}</td>
              <td className="n">{a.umurBulan / 12} th</td>
              <td className="n">{rp(a.harga)}</td>
              <td className="n">{rp(a.bulanan)}</td>
              <td className="n">{rp(a.akum)}</td>
              <td className="n">{rp(a.harga - a.akum)}</td>
            </tr>
          ))}
        </Tabel>
        <p className="mt-2 text-13 text-muted-foreground">Akumulasi & nilai buku di tabel = hitungan per hari ini. Yang masuk buku hanya bulan yang sudah dibukukan.</p>
      </Kotak>
    </div>
  );
}

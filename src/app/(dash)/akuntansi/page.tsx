import Link from "next/link";
import { requireAk } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { cutoff, saldoPer, mutasiPeriode, hariIni } from "@/server/akuntansi";
import { neraca, labaRugi } from "@/lib/akuntansi/aturan";
import { Judul, Kotak, Belum, Tabel, rp, awalBulan } from "@/components/akuntansi/ui";

export default async function AkuntansiPage() {
  await requireAk("finance");
  const c = await cutoff();
  if (!c) return (<div className="space-y-5"><Judul judul="Akuntansi" /><Belum /></div>);
  const hari = hariIni();
  const [akun, bulan, jurnal, terakhir] = await Promise.all([
    saldoPer(hari),
    mutasiPeriode(awalBulan(), hari),
    prisma.akJurnal.count(),
    prisma.akSetting.findUnique({ where: { key: "posting:terakhir" } }),
  ]);
  const nr = neraca(akun);
  const lr = labaRugi(bulan);
  const kas = akun.filter((a) => a.tipe === "BANK" && a.saldo !== 0);
  const post = terakhir ? (JSON.parse(terakhir.value) as { at: string; dibuat: number; dilewati: number }) : null;
  const kartu = [
    ["Total aset", nr.aset, "/akuntansi/neraca"],
    ["Kas & bank", kas.reduce((s, a) => s + a.saldo, 0), "/akuntansi/buku-besar"],
    ["Penjualan bulan ini", lr.pendapatan, "/akuntansi/laba-rugi"],
    ["Laba bersih bulan ini", lr.bersih, "/akuntansi/laba-rugi"],
  ] as const;
  return (
    <div className="space-y-5">
      <Judul judul="Akuntansi" ket={`Saldo awal dari Accurate per ${c}. ${jurnal} jurnal di Hub sejak itu.`} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kartu.map(([l, v, h]) => (
          <Link key={l} href={h} className="rounded-xl border bg-card p-4 transition-colors hover:bg-accent">
            <p className="text-13 text-muted-foreground">{l}</p>
            <p className="mt-1 text-20 font-semibold tabular-nums">Rp{rp(v)}</p>
          </Link>
        ))}
      </div>
      {nr.selisih !== 0 && <Kotak><p className="text-14 text-red-600">Neraca tidak seimbang: selisih Rp{rp(nr.selisih)}. Cek saldo awal di Impor Accurate.</p></Kotak>}
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Kotak judul="Kas & bank hari ini">
          <Tabel kolom={["Kode", "Akun", "Saldo"]} angka={[2]}>
            {kas.map((a) => (
              <tr key={a.kode}>
                <td className="tabular-nums text-muted-foreground">{a.kode}</td>
                <td><Link href={`/akuntansi/buku-besar?akun=${a.kode}`} className="hover:underline">{a.nama}</Link></td>
                <td className="n">{rp(a.saldo)}</td>
              </tr>
            ))}
          </Tabel>
        </Kotak>
        <Kotak judul="Jurnal otomatis">
          <p className="text-14 text-muted-foreground">{post ? `Terakhir ${new Date(post.at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}: ${post.dibuat} dibukukan, ${post.dilewati} dilewati.` : "Belum pernah dijalankan."}</p>
          <Link href="/akuntansi/otomatis" className="mt-3 inline-block text-14 underline">Bukukan transaksi Hub</Link>
        </Kotak>
      </div>
    </div>
  );
}

import { requireAk } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { cutoff } from "@/server/akuntansi";
import { imporAccurate } from "@/server/actions/akuntansi";
import { Judul, Pesan, Kotak, tombolUtama } from "@/components/akuntansi/ui";

const FILE = [
  ["Daftar Akun", "Buku Besar → Akun Perkiraan → Ekspor ke Excel", "akun"],
  ["Neraca Percobaan", "Daftar Laporan → Buku Besar → Neraca Percobaan → Ekspor Excel. Tanggal akhirnya jadi tanggal saldo awal Hub", "neraca"],
  ["Pemasok", "Pembelian → Pemasok → Ekspor ke Excel", "pemasok"],
  ["Aset Tetap", "Aset Tetap → Ekspor ke Excel", "aset"],
  ["Faktur Belum Lunas (Utang)", "Daftar Laporan → Utang → Faktur Belum Lunas, per tanggal yang sama dengan neraca", "utang"],
  ["Faktur Belum Lunas (Piutang)", "Daftar Laporan → Piutang → Faktur Belum Lunas, per tanggal yang sama", "piutang"],
  ["Nilai Persediaan (HPP)", "Daftar Laporan → Persediaan → Nilai Persediaan, semua kategori, periode panjang (mis. 1 Jan s/d hari ini) supaya barang yang sempat keluar-masuk punya HPP. Dicocokkan ke varian Hub lewat SKU atau nama; yang ragu dicek di HPP Barang", "persediaan"],
] as const;

export default async function ImporPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAk("finance");
  const sp = await searchParams;
  const [c, akun, pemasok, aset, utang, piutang, hpp] = await Promise.all([
    cutoff(),
    prisma.akAkun.count(),
    prisma.akPemasok.count(),
    prisma.akAset.count(),
    prisma.akFaktur.count({ where: { jenis: "BELI", awal: true } }),
    prisma.akFaktur.count({ where: { jenis: "JUAL", awal: true } }),
    prisma.akHpp.count(),
  ]);
  const jumlah: Record<string, string> = { akun: `${akun} akun`, neraca: c ? `per ${c}` : "belum", pemasok: `${pemasok}`, aset: `${aset}`, utang: `${utang} faktur`, piutang: `${piutang} faktur`, persediaan: `${hpp} barang` };
  return (
    <div className="space-y-5">
      <Judul judul="Impor Accurate" ket="Upload file ekspor Accurate Online. Jenis file dikenali otomatis, boleh sekaligus banyak. Data produk tidak diambil dari Accurate: pakai Produk Master Hub. Dari Accurate hanya HPP barang yang ada di Hub." />
      <Pesan sp={sp} />
      <Kotak>
        <form action={imporAccurate} className="flex flex-wrap items-center gap-3">
          <input type="file" name="file" accept=".xlsx" multiple required className="text-14" />
          <button className={tombolUtama}>Impor</button>
        </form>
        <p className="mt-3 text-13 text-muted-foreground">Impor ulang aman: data diperbarui, bukan dobel. Neraca percobaan baru mengganti saldo awal semua akun.</p>
      </Kotak>
      <Kotak judul="File yang dibutuhkan">
        <ol className="space-y-2 text-14">
          {FILE.map(([nama, cara, k], i) => (
            <li key={k} className="flex gap-3">
              <span className="w-5 shrink-0 tabular-nums text-muted-foreground">{i + 1}</span>
              <div className="flex-1">
                <p className="font-medium">{nama}</p>
                <p className="text-13 text-muted-foreground">{cara}</p>
              </div>
              <span className="shrink-0 text-13 tabular-nums text-muted-foreground">{jumlah[k]}</span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-13 text-muted-foreground">Untuk uji paralel satu bulan penuh: ekspor neraca percobaan dan faktur belum lunas per akhir bulan lalu, lalu bukukan transaksi bulan ini di Jurnal Otomatis dan bandingkan dengan Accurate.</p>
      </Kotak>
    </div>
  );
}

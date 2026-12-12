import { requireAk } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { akunPilihan, petaSemua, PETA_TETAP, hariIni, cutoff, getSetting } from "@/server/akuntansi";
import { simpanPeta } from "@/server/actions/akuntansi";
import { SUMBER, MDR_QRIS, type Sumber } from "@/server/akuntansi-otomatis";
import { DEBIT_KASIR, KREDIT_KASIR, METODE_MDR, TRANSFER_KASIR } from "@/lib/rekening";
import { kota } from "@/lib/akuntansi/aturan";
import { PostingForm } from "@/components/akuntansi/posting-form";
import { Judul, Pesan, Kotak, Belum, inputCls, tombolCls, awalBulan } from "@/components/akuntansi/ui";

const LABEL: Record<string, string> = {
  penjualan: "Penjualan", diskon: "Diskon penjualan", piutang: "Piutang pelanggan (kurang bayar)", hpp: "Beban pokok penjualan (HPP)", persediaan: "Persediaan (lainnya)",
  belumtagih: "Utang pembelian belum ditagih", utang: "Utang usaha", ppnmasukan: "PPN masukan", ppnkeluaran: "PPN keluaran", mpadj: "Penyesuaian marketplace",
  "beban:lain": "Pengeluaran tanpa kategori",
  returjual: "Retur penjualan", returbeli: "Retur ke supplier (mengurangi utang)", selisihstok: "Selisih stock opname", uangmuka: "Uang muka penjualan (DP)",
  refund: "Refund pelanggan", cashback: "Cashback pelanggan", adminbank: "Biaya admin bank", "penjualan:Jasa": "Pendapatan jasa (pasang senar)",
  "bayar:Transfer": "Terima Transfer (hanya data lama / tanpa pilihan rekening)",
  "bayar:QRIS": "Terima QRIS Midtrans (uang cair, sudah dipotong MDR)",
  "penjualan:SHOPEE": "Penjualan Shopee otomatis (kosongkan bila diinput manual di Penjualan Online)",
  "penjualan:TOKOPEDIA": "Penjualan Tokopedia otomatis (kosongkan bila diinput manual di Penjualan Online)",
  "penjualan:WEBSITE": "Penjualan tirtonic.com otomatis (kosongkan bila diinput manual di Penjualan Online)",
};
const label = (k: string) => {
  if (LABEL[k]) return LABEL[k];
  const [a, b, c] = k.split(":");
  if (a === "persediaan") return `Persediaan ${b}${c ? ` · gudang ${c}` : ""}`;
  if (a === "bayar") return `Terima ${b}${c ? ` · ${c}` : ""}`;
  if (a === "setor") return `Setor tunai ke bank · ${b}`;
  if (a === "bank") return `Rekening ${b} (pengeluaran · hanya data lama / tanpa pilihan rekening)`;
  if (a === "mp") return b === "WEBSITE" ? "Saldo tirtonic.com (uang pesanan web)" : `Saldo ${b}`;
  if (a === "mpfee") return `Potongan ${b}`;
  if (a === "cair") return `Rekening tujuan dana ${b}`;
  if (a === "beban") return `Pengeluaran: ${b}`;
  return k;
};

export default async function OtomatisPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAk("finance");
  const sp = await searchParams;
  if (!(await cutoff())) return (<div className="space-y-5"><Judul judul="Jurnal Otomatis" /><Belum /></div>);
  const [akun, peta, cabang, kategori, terakhir, mdr] = await Promise.all([
    akunPilihan(),
    petaSemua(),
    prisma.branch.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    prisma.cashout.groupBy({ by: ["category"], where: { approvedAt: { not: null } }, _count: true }),
    prisma.akSetting.findUnique({ where: { key: "posting:terakhir" } }),
    Promise.all(METODE_MDR.map(async (m) => [m, await getSetting(`mdr:${m}`)] as const)),
  ]);
  const lap = terakhir ? (JSON.parse(terakhir.value) as { kurang: Record<string, number>; tanpaModal: string[]; tanpaModalJumlah: number }) : null;
  const kota2 = cabang.filter((b) => !/office|kantor/i.test(b.name)).map((b) => kota(b.name)); // Tirtonic Office = kantor, tidak berjualan
  const kunci = [
    ...PETA_TETAP,
    ...kota2.flatMap((k) => [`bayar:Tunai:${k}`, `setor:${k}`]),
    ...[...DEBIT_KASIR, ...KREDIT_KASIR, ...TRANSFER_KASIR, "Transfer", "QRIS"].map((m) => `bayar:${m}`),
    ...["MANDIRI", "BCA", "BRI"].map((b) => `bank:${b}`),
    ...["Raket", "Sepatu", "Senar", "Apparel", "Aksesoris"].flatMap((k) => kota2.map((c) => `persediaan:${k}:${c}`)),
    "cair:SHOPEE", "cair:TOKOPEDIA", "mp:WEBSITE", "penjualan:SHOPEE", "penjualan:TOKOPEDIA", "penjualan:WEBSITE",
    ...kategori.map((c) => `beban:${c.category ?? "-"}`),
    ...Object.keys(lap?.kurang ?? {}).filter((k) => !k.includes(" ")),
    ...[...peta.keys()].filter((k) => !k.startsWith("aset:") && k !== "modal"),
  ];
  const semua = [...new Set(kunci)];
  // Opsional: penjualan otomatis per platform & persediaan per gudang (kosong = tidak dipakai, bukan kekurangan).
  const opsional = (k: string) => /^penjualan:(SHOPEE|TOKOPEDIA|WEBSITE)$/.test(k) || k.split(":").length === 3 && k.startsWith("persediaan:");
  const kosong = semua.filter((k) => !peta.get(k) && !opsional(k));
  return (
    <div className="space-y-5">
      <Judul judul="Jurnal Otomatis" ket="Semua transaksi Hub (kasir, online, marketplace, web, pengeluaran, setoran, barang masuk, retur, opname, transfer) dibukukan otomatis tiap malam 23.00 WIB untuk 7 hari terakhir. Tombol di bawah untuk membukukan sekarang." />
      <Pesan sp={sp} />
      <Kotak judul="Bukukan transaksi">
        <PostingForm dari={awalBulan()} sampai={hariIni()} sumber={Object.keys(SUMBER) as Sumber[]} balik="/akuntansi/otomatis" />
      </Kotak>
      {lap && (lap.tanpaModalJumlah > 0 || Object.keys(lap.kurang).length > 0) && (
        <Kotak judul="Perlu dilengkapi">
          {Object.keys(lap.kurang).length > 0 && <p className="text-14">Akun belum dipetakan: {Object.entries(lap.kurang).map(([k, v]) => `${label(k)} (${v})`).join(", ")}</p>}
          {lap.tanpaModalJumlah > 0 && (
            <p className="mt-2 text-14 text-muted-foreground">
              {lap.tanpaModalJumlah} barang terjual belum punya harga modal di Hub (nota Purchasing), jadi HPP-nya belum dibukukan: {lap.tanpaModal.slice(0, 15).join(", ")}{lap.tanpaModalJumlah > 15 ? ", …" : ""}
            </p>
          )}
        </Kotak>
      )}
      <Kotak judul={`Peta akun${kosong.length ? ` · ${kosong.length} belum diisi` : ""}`}>
        <form action={simpanPeta} className="space-y-2">
          <datalist id="peta-akun">{akun.map((a) => <option key={a.kode} value={a.kode}>{a.nama}</option>)}</datalist>
          <div className="grid gap-x-6 gap-y-2 lg:grid-cols-2">
            {semua.map((k) => (
              <label key={k} className="flex items-center gap-3 text-14">
                <span className={`flex-1 ${peta.get(k) || opsional(k) ? "" : "text-red-600"}`}>{label(k)}{opsional(k) ? <span className="text-muted-foreground"> · opsional</span> : null}</span>
                <select name={`peta:${k}`} defaultValue={peta.get(k) ?? ""} className={`${inputCls} w-64`}>
                  <option value="">Belum dipetakan</option>
                  {akun.map((a) => <option key={a.kode} value={a.kode}>{a.kode} {a.nama}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div className="space-y-2 border-t pt-3 text-14">
            <p>MDR per metode (%) · rekening dapat bersih, potongan dibukukan ke biaya admin bank</p>
            <div className="grid gap-x-6 gap-y-2 lg:grid-cols-3">
              {mdr.map(([m, v]) => (
                <label key={m} className="flex items-center gap-3">
                  <span className="flex-1">{m === "QRIS" ? "QRIS Midtrans" : m}</span>
                  <input name={`mdr:${m}`} type="number" step="0.01" min="0" max="10" defaultValue={v ?? (m === "QRIS" ? MDR_QRIS : "0")} className={`${inputCls} w-24`} />
                </label>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-2 border-t pt-3">
            <input name="kunciBaru" placeholder="Kunci lain, mis. bayar:Shopee" className={`${inputCls} w-64`} />
            <input name="akunBaru" list="peta-akun" placeholder="Kode akun" className={`${inputCls} w-32`} />
            <button className={tombolCls}>Simpan peta</button>
          </div>
        </form>
      </Kotak>
    </div>
  );
}

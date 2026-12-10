import { requireMenu } from "@/server/auth/akses";

const bulanIni = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);

/** Rekap Order Specialist: pilih bulan → buka laporan (slide) → Export PDF. */
export default async function RekapPage() {
  await requireMenu("rekap", "view");
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-xl flex-col justify-center space-y-4 text-center">
      <div>
        <h1 className="text-24 font-semibold">Rekap Order Specialist</h1>
        <p className="text-14 text-muted-foreground">
          Laporan bulanan resmi Tirtonichub: chat semua kanal, waktu balas, closing, pesanan & omzet per marketplace, iklan, retur, komentar IG, dan ulasan.
        </p>
      </div>
      <form action="/rekap-os" target="_blank" className="flex items-end gap-2 rounded-lg border p-4 text-left">
        <label className="flex-1 text-12 font-medium">
          Bulan
          <input type="month" name="bulan" defaultValue={bulanIni()} max={bulanIni()} required className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-14" />
        </label>
        <button className="h-10 rounded-md bg-primary px-4 font-semibold text-primary-foreground">Buka laporan</button>
      </form>
      <p className="text-12 text-muted-foreground">Laporan terbuka di tab baru, lalu klik <b>Export PDF</b> → pilih “Simpan sebagai PDF”, orientasi <b>Lanskap</b>, centang <b>Grafik latar</b>.</p>
    </div>
  );
}

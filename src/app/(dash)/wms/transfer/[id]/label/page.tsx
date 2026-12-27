import QRCode from "qrcode";
import { requireWms } from "@/server/auth/rbac";
import { transferBoleh } from "@/server/transfer-akses";
import { tokoGudang } from "@/server/pos-catalog";
import { BASE } from "@/server/pindah-barang";
import { CetakButton } from "@/components/wms/cetak";

/** Label QR per dus. Scan di cabang tujuan → halaman buka dus (harus login). */
export default async function LabelDus({ params }: { params: Promise<{ id: string }> }) {
  await requireWms();
  const { t } = await transferBoleh((await params).id);
  const toko = await tokoGudang();
  const cab = (b: string) => toko.find((x) => x.id === b)?.label ?? "?";
  const qr = await Promise.all(Array.from({ length: t.dus }, (_, i) => QRCode.toDataURL(`${BASE}/wms/transfer/${t.id}/buka?dus=${i + 1}`, { margin: 1, width: 360 })));
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 print:hidden">
        <h1 className="text-24 font-semibold">Label dus {t.no}</h1>
        <CetakButton />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
        {qr.map((src, i) => (
          <div key={i} className="break-inside-avoid rounded-lg border bg-white p-4 text-center text-black">
            <p className="text-18 font-bold">{cab(t.dariId)} → {cab(t.keId)}</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- QR data URL */}
            <img src={src} alt={`QR dus ${i + 1}`} className="mx-auto my-2 w-56" />
            <p className="text-16 font-semibold">{t.no} · Dus {i + 1}/{t.dus}</p>
            <p className="text-12">Scan QR sebelum membuka dus</p>
          </div>
        ))}
      </div>
    </div>
  );
}

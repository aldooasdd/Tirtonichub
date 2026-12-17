import Link from "next/link";
import { requireWms } from "@/server/auth/rbac";
import { tokoGudang } from "@/server/pos-catalog";
import { bacaStokAccurate, katalogWms } from "@/server/wms";
import { CekPasangan } from "@/components/wms/cek-pasangan";

/** Pasangan nama Accurate ↔ Hub yang ragu saat impor stok: orang toko / Finance tekan Benar / Salah. */
export default async function PasanganPage() {
  await requireWms();
  const [s, toko, { byKey }] = await Promise.all([bacaStokAccurate(), tokoGudang(), katalogWms()]);
  const label = new Map(toko.map((t) => [t.id, t.label]));
  const rows = (s?.pasangan ?? [])
    .filter((p) => p.status === "CEK")
    .sort((a, b) => b.skor - a.skor)
    .map((p) => ({ ...p, img: byKey.get(p.sku)?.img ?? null, stok: Object.entries(s?.qty[p.kode] ?? {}).map(([id, n]) => `${label.get(id) ?? "?"} ${n}`).join(" · ") || "stok 0" }));
  const sudah = (s?.pasangan ?? []).filter((p) => p.status !== "CEK").length;
  return (
    <div className="space-y-4">
      <div>
        <Link href="/wms/opname" className="text-14 text-muted-foreground">← Stock Opname</Link>
        <h1 className="text-24 font-semibold">Cek Pasangan Accurate</h1>
        <p className="text-14 text-muted-foreground">
          Nama barang Accurate yang mirip barang Hub tapi belum pasti. Benar = stok Accurate masuk opname impor cabang (berubah setelah opname disetujui). {rows.length} menunggu · {sudah} sudah diputuskan.
        </p>
      </div>
      <CekPasangan rows={rows} />
    </div>
  );
}

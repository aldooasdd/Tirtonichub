import { requireWms } from "@/server/auth/rbac";
import { DokPage } from "@/server/wms-dok-page";

export default async function TerimaPage() {
  await requireWms();
  return <DokPage jenis={["TERIMA"]} judul="Barang Masuk" ket="Terima barang dari supplier: scan / ketik barang, isi jumlah rusak hasil QC. Yang lolos QC langsung menambah stok cabang (Shopee & Tokopedia)." />;
}

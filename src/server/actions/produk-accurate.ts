"use server";

import { revalidatePath } from "next/cache";
import { requireMenu } from "@/server/auth/akses";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import { setDihapus, sinkronProdukAccurate } from "@/server/produk-accurate";

/** Tombol "Sinkron sekarang": jalan di latar (±2 menit + unduh foto baru), halaman cukup dimuat ulang. */
export async function mulaiSinkronAccurate(): Promise<void> {
  const ctx = await requireMenu("produk-accurate", "manage");
  void sinkronProdukAccurate();
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "produk_accurate_sinkron", entity: "ProdukAccurate", entityId: "semua" });
  await new Promise((r) => setTimeout(r, 1500)); // status "sedang sinkron" sempat tersimpan
  revalidatePath("/channel/produk/accurate");
}

/** Hapus (sembunyikan) barang yang sudah tidak ada; balik = pulihkan. Data Accurate tidak diubah. */
export async function hapusProdukAccurate(form: FormData): Promise<void> {
  const ctx = await requireMenu("produk-accurate", "manage");
  const ids = form.getAll("id").map(Number).filter(Number.isInteger);
  if (!ids.length) return;
  const balik = form.get("balik") === "1";
  await setDihapus(ids, !balik);
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: balik ? "produk_accurate_pulihkan" : "produk_accurate_hapus", entity: "ProdukAccurate", entityId: ids.slice(0, 50).join(",") });
  revalidatePath("/channel/produk/accurate");
}

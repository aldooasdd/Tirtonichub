"use server";

import { revalidatePath } from "next/cache";
import { requireMenu } from "@/server/auth/akses";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import { sinkronProdukAccurate } from "@/server/produk-accurate";

/** Tombol "Sinkron sekarang": jalan di latar (±2 menit + unduh foto baru), halaman cukup dimuat ulang. */
export async function mulaiSinkronAccurate(): Promise<void> {
  const ctx = await requireMenu("produk-accurate", "manage");
  void sinkronProdukAccurate();
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "produk_accurate_sinkron", entity: "ProdukAccurate", entityId: "semua" });
  await new Promise((r) => setTimeout(r, 1500)); // status "sedang sinkron" sempat tersimpan
  revalidatePath("/channel/produk/accurate");
}

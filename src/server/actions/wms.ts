"use server";

import { revalidatePath } from "next/cache";
import { requireWms } from "@/server/auth/rbac";
import { ulangGerak } from "@/server/stok-gerak";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";

/** Kartu Stok: ulangi sinkron gerak yang gagal ke Shopee/Tokopedia. */
export async function ulangSinkron(fd: FormData): Promise<void> {
  const ctx = await requireWms();
  const id = String(fd.get("id") ?? "");
  const r = await ulangGerak(id);
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_ulang_sinkron", entity: "StokGerak", entityId: id, after: r });
  revalidatePath("/wms/kartu-stok");
}

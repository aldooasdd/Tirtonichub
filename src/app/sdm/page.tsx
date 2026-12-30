import type { Metadata } from "next";
import { requireAuth } from "@/server/auth/rbac";
import { sdmRoleDari } from "@/lib/sdm";
import { katalogToko } from "@/server/sdm-katalog";
import { SdmClient } from "@/components/sdm/sdm-client";

export const metadata: Metadata = { title: "SDM++ · Tirtonic" };

// App terpisah seperti Tirtonic Studio: layar penuh, tanpa sidebar Hub; login tetap akun Hub.
export default async function SdmPage() {
  const ctx = await requireAuth();
  return <SdmClient userId={ctx.userId} awal={sdmRoleDari(ctx.activeRole)} katalog={await katalogToko()} />;
}

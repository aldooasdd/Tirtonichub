import { requireAuth } from "@/server/auth/rbac";
import { sdmRoleDari } from "@/lib/sdm";
import { SdmClient } from "@/components/sdm/sdm-client";

export default async function SdmPage() {
  const ctx = await requireAuth();
  return <SdmClient userId={ctx.userId} awal={sdmRoleDari(ctx.activeRole)} />;
}

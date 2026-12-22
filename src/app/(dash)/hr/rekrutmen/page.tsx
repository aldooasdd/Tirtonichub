import { requireRecruitment } from "@/server/auth/rbac";
import { webPelamar, type Pelamar } from "@/server/rekrutmen";
import { RekrutmenClient } from "@/components/hr/rekrutmen-client";

export const dynamic = "force-dynamic";

export default async function RekrutmenPage() {
  await requireRecruitment();
  let rows: Pelamar[] = [];
  let error: string | null = null;
  try {
    rows = (await webPelamar<{ pelamar: Pelamar[] }>()).pelamar;
  } catch (e) {
    error = (e as Error).message;
  }
  return <RekrutmenClient rows={rows} error={error} />;
}

import { requireRecruitment } from "@/server/auth/rbac";
import { webLowongan, type Lowongan } from "@/server/rekrutmen";
import { LowonganClient } from "@/components/hr/lowongan-client";

export const dynamic = "force-dynamic";

export default async function LowonganPage() {
  await requireRecruitment();
  let rows: Lowongan[] = [];
  let error: string | null = null;
  try {
    rows = (await webLowongan<{ lowongan: Lowongan[] }>()).lowongan;
  } catch (e) {
    error = (e as Error).message;
  }
  return <LowonganClient rows={rows} error={error} />;
}

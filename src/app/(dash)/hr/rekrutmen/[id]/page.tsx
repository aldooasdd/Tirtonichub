import { notFound } from "next/navigation";
import { requireRecruitment } from "@/server/auth/rbac";
import { webPelamar, type Pelamar, type Rincian, type Karakter } from "@/server/rekrutmen";
import { PelamarDetail } from "@/components/hr/pelamar-detail";

export const dynamic = "force-dynamic";

export default async function PelamarPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRecruitment();
  const { id } = await params;
  const d = await webPelamar<{ pelamar: Pelamar; cvUrl: string | null; rincian: Rincian[] | null; karakter: Karakter[] | null }>({ query: { id } }).catch(() => null);
  if (!d) notFound();
  return <PelamarDetail p={d.pelamar} cvUrl={d.cvUrl} rincian={d.rincian} karakter={d.karakter} />;
}

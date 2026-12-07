import { requireMenu } from "@/server/auth/akses";
import { DanaCair } from "@/components/channel/dana-cair";

export default async function ChannelDanaPage({ searchParams }: { searchParams: Promise<{ bulan?: string; tab?: string }> }) {
  await requireMenu("settlement", "view");
  return <DanaCair searchParams={searchParams} channel />;
}

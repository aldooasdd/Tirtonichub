import { requireAk } from "@/server/auth/rbac";
import { FakturHalaman } from "@/components/akuntansi/faktur-halaman";

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; semua?: string }> }) {
  await requireAk("finance");
  return <FakturHalaman jenis="JUAL" sp={await searchParams} />;
}

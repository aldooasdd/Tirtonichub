import { requireAfiliator } from "@/server/afiliasi";
import { PortalShell } from "@/components/afiliasi/shell";

export const dynamic = "force-dynamic";

export default async function PortalAfiliasiLayout({ children }: { children: React.ReactNode }) {
  const a = await requireAfiliator();
  return <PortalShell nama={a.nama} wa={a.waNumber}>{children}</PortalShell>;
}

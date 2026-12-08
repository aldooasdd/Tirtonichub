import { redirect } from "next/navigation";
import { DarkGradientBg } from "@/components/ui/elegant-dark-pattern";
import { MasukAfiliator } from "@/components/afiliasi/auth";
import { getAfiliator } from "@/server/afiliasi";

export const metadata = { title: "Portal Affiliator · Tirtonic" };

export default async function AfiliasiMasukPage() {
  if (await getAfiliator()) redirect("/afiliasi/produk");
  return (
    <DarkGradientBg>
      <div className="flex min-h-dvh items-center justify-center p-4">
        <div className="w-full max-w-sm"><MasukAfiliator /></div>
      </div>
    </DarkGradientBg>
  );
}

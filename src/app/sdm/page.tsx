import type { Metadata } from "next";
import { requireAuth } from "@/server/auth/rbac";
import { sdmRoleDari } from "@/lib/sdm";
import { SdmClient } from "@/components/sdm/sdm-client";

export const metadata: Metadata = { title: "SDM++ · Tirtonic" };

// App terpisah seperti Tirtonic Studio: layar penuh, tanpa sidebar Hub; login tetap akun Hub.
export default async function SdmPage() {
  const ctx = await requireAuth();
  return (
    <div className="min-h-dvh bg-[#f6f6f4]">
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-black/10 bg-white px-4 text-black md:px-8">
        <span className="text-16 font-bold tracking-tight">SDM++ <span className="font-normal text-black/50">Tirtonic</span></span>
        <a href="/beranda" className="rounded-md border border-black/15 px-3 py-1.5 text-14 hover:border-black/40">Kembali ke Hub</a>
      </header>
      <main className="p-3 md:p-6"><SdmClient userId={ctx.userId} awal={sdmRoleDari(ctx.activeRole)} /></main>
    </div>
  );
}

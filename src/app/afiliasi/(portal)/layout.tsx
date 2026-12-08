import Link from "next/link";
import { requireAfiliator } from "@/server/afiliasi";
import { keluarAfiliator } from "@/server/actions/afiliasi";

export const dynamic = "force-dynamic";

export default async function PortalAfiliasiLayout({ children }: { children: React.ReactNode }) {
  const a = await requireAfiliator();
  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-40 flex items-center gap-4 border-b bg-background/95 px-4 py-3 backdrop-blur">
        <p className="font-semibold">Tirtonic Affiliator</p>
        <nav className="flex gap-3 text-14">
          <Link href="/afiliasi/produk" className="hover:underline">Produk</Link>
          <Link href="/afiliasi/pesanan" className="hover:underline">Pesanan saya</Link>
        </nav>
        <span className="ml-auto hidden text-12 text-muted-foreground sm:inline">{a.nama}</span>
        <form action={keluarAfiliator}>
          <button className="text-12 font-semibold underline">Keluar</button>
        </form>
      </header>
      <main className="mx-auto max-w-6xl p-4">{children}</main>
    </div>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, LogOut, Receipt, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { avatarColor } from "@/lib/avatar-color";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { keluarAfiliator } from "@/server/actions/afiliasi";

const MENU = [
  { href: "/afiliasi/produk", label: "Dashboard", icon: LayoutDashboard },
  { href: "/afiliasi/pesanan", label: "Pesanan saya", icon: Receipt },
  { href: "/afiliasi/pengaturan", label: "Pengaturan", icon: Settings },
];
const inisial = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";

/** Kerangka portal affiliator — tampilan sama dengan Tirtonichub (sidebar kiri, kapsul akun, bottom nav HP). */
export function PortalShell({ nama, wa, children }: { nama: string; wa: string; children: React.ReactNode }) {
  const path = usePathname();
  // di portal.tirtonichub.com path tampil tanpa /afiliasi
  const aktif = (href: string) => path === href || path.startsWith(href + "/") || path === href.replace("/afiliasi", "");
  return (
    <div className="flex h-dvh overflow-hidden">
      <aside className="hidden w-64 shrink-0 md:flex md:flex-col">
        <div className="flex h-16 items-center gap-2 px-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-ball.png" alt="Tirtonic" className="h-8 w-8 object-contain dark:invert" />
          <span className="font-semibold">Tirtonic Affiliator.</span>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 px-3">
          {MENU.map((m) => (
            <Link
              key={m.href}
              href={m.href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-14 transition-colors",
                aktif(m.href) ? "bg-accent font-semibold text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              <m.icon className="h-[18px] w-[18px]" /> {m.label}
            </Link>
          ))}
        </nav>
        <div className="p-3">
          <div className="flex items-center gap-2 rounded-2xl border bg-card px-2 py-2 shadow-lg">
            <Avatar className="h-8 w-8">
              <AvatarFallback className={cn("font-semibold", avatarColor(nama))}>{inisial(nama)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-14 font-medium">{nama}</p>
              <p className="truncate text-12 text-muted-foreground">{wa}</p>
            </div>
            <form action={keluarAfiliator}>
              <button title="Keluar" className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground">
                <LogOut className="h-[18px] w-[18px]" />
              </button>
            </form>
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center gap-2 border-b px-4 md:hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-ball.png" alt="Tirtonic" className="h-7 w-7 object-contain dark:invert" />
          <span className="flex-1 font-semibold">Tirtonic Affiliator.</span>
          <form action={keluarAfiliator}>
            <button title="Keluar" className="rounded-md p-2 text-muted-foreground"><LogOut className="h-[18px] w-[18px]" /></button>
          </form>
        </header>
        <main className="min-w-0 flex-1 overflow-y-auto p-4 pb-24 md:p-6 md:pb-6">{children}</main>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[calc(env(safe-area-inset-bottom)+10px)] md:hidden">
        <div className="flex rounded-full border border-white/15 bg-background/70 p-1 shadow-[0_8px_30px_rgba(0,0,0,0.18)] backdrop-blur-xl">
          {MENU.map((m) => (
            <Link
              key={m.href}
              href={m.href}
              className={cn("flex flex-1 flex-col items-center gap-0.5 rounded-full py-2 text-[11px]", aktif(m.href) ? "bg-background/80 text-foreground shadow" : "text-muted-foreground/70")}
            >
              <m.icon size={18} strokeWidth={1.8} /> {m.label}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

import { redirect } from "next/navigation";
import { getSession, sesiAsli } from "@/server/auth/session";
import { kembaliKeAkunSaya } from "@/server/actions/login-sebagai";
import { SessionProvider } from "@/components/layout/active-role-context";
import { AppShell } from "@/components/layout/app-shell";
import { RouteReveal } from "@/components/route-reveal";
import { Presence } from "@/components/presence";
import { prisma } from "@/server/db";
import { timeAgo } from "@/lib/datetime";
import { aksesUntuk } from "@/server/auth/akses";

export default async function DashLayout({ children }: LayoutProps<"/">) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!s.activeRole) redirect("/login"); // tak punya role → tak bisa masuk dashboard

  const [notifRows, unreadCount, akses, asli] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: s.user.id },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, title: true, link: true, createdAt: true },
    }),
    prisma.notification.count({ where: { userId: s.user.id, readAt: null } }),
    aksesUntuk(s.user.id, s.roles),
    sesiAsli(),
  ]);

  const notifications = notifRows.map((n) => ({
    id: n.id,
    title: n.title,
    link: n.link,
    time: timeAgo(n.createdAt),
  }));

  return (
    <SessionProvider
      user={{ fullName: s.user.fullName, email: s.user.email }}
      role={s.activeRole}
      roles={s.roles}
      akses={akses}
    >
      {asli && (
        <form action={kembaliKeAkunSaya} className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-2 bg-amber-500 px-3 py-1.5 text-14 text-black">
          <span>
            Kamu masuk sebagai <b>{s.user.fullName}</b> ({asli.user.fullName})
          </span>
          <button type="submit" className="rounded-md bg-black/80 px-2 py-0.5 font-medium text-white hover:bg-black">
            Kembali ke akun saya
          </button>
        </form>
      )}
      <AppShell
        notifications={notifications}
        notifCount={unreadCount}
      >
        <RouteReveal>{children}</RouteReveal>
      </AppShell>
      <Presence />
    </SessionProvider>
  );
}

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/session";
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

  const [notifRows, unreadCount, akses] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: s.user.id },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, title: true, link: true, createdAt: true },
    }),
    prisma.notification.count({ where: { userId: s.user.id, readAt: null } }),
    aksesUntuk(s.user.id, s.roles),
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

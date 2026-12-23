import { NextRequest } from "next/server";
import { prisma } from "@/server/db";

export const dynamic = "force-dynamic";

// tirtonic.com: daftar nama stringer untuk dropdown antrian stringing = karyawan aktif ber-role SALES,
// kecuali yang juga ORDER_SPECIALIST (OS tidak menyenar). Nama = panggilan (nickname) atau kata pertama nama lengkap.
// Kunci x-points-secret.
export async function GET(req: NextRequest) {
  const secret = process.env.POINTS_API_SECRET;
  if (!secret || req.headers.get("x-points-secret") !== secret) return new Response("Unauthorized", { status: 401 });
  const users = await prisma.user.findMany({
    where: {
      isActive: true,
      roles: { some: { role: { code: "SALES" } } },
      NOT: { roles: { some: { role: { code: "ORDER_SPECIALIST" } } } },
    },
    select: { fullName: true, nickname: true, branch: { select: { name: true } } },
    orderBy: { fullName: "asc" },
  });
  const besar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const stringer = users
    .map((u) => ({ nama: besar(u.nickname?.trim() || u.fullName.trim().split(/\s+/)[0]), cabang: u.branch?.name ?? null }))
    .sort((a, b) => a.nama.localeCompare(b.nama));
  return Response.json({ stringer });
}

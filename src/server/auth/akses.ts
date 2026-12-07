import { cache } from "react";
import { redirect } from "next/navigation";
import { prisma } from "@/server/db";
import { hitungAkses, cukup, type Level } from "@/lib/akses";
import { requireAuth, ForbiddenError, type AuthContext } from "./rbac";

/** Level akses menu Channel user ini (gabungan peran + izin khusus). Sekali per request. */
export const aksesUntuk = cache(async (userId: string, roles: readonly string[]): Promise<Record<string, Level>> => {
  const [peran, user] = await Promise.all([
    prisma.aksesPeran.findMany({ select: { role: true, menuKey: true, level: true } }),
    prisma.aksesUser.findMany({ where: { userId }, select: { menuKey: true, level: true } }),
  ]);
  return hitungAkses(roles, { peran, user });
});

export async function aksesSaya(): Promise<Record<string, Level>> {
  const ctx = await requireAuth();
  return aksesUntuk(ctx.userId, ctx.allRoles);
}

/** Guard menu Channel. Halaman: perlu "view" → tanpa akses dialihkan ke Beranda. Aksi: perlu "manage" → ditolak. */
export async function requireMenu(key: string, perlu: "view" | "manage" = "manage"): Promise<AuthContext> {
  const ctx = await requireAuth();
  const lv = (await aksesUntuk(ctx.userId, ctx.allRoles))[key] ?? "none";
  if (cukup(lv, perlu)) return ctx;
  if (perlu === "view") redirect("/beranda");
  throw new ForbiddenError(lv === "view" ? "Akses menu ini hanya lihat." : "Tidak ada akses ke menu ini.");
}

/** Lolos bila salah satu menu cukup (dipakai aksi gudang bersama: Pasangkan Tag, Data Tag, Stok Gudang, Cek SKU, Gudang). */
export async function requireSalahSatu(keys: string[], perlu: "view" | "manage"): Promise<AuthContext> {
  const ctx = await requireAuth();
  const ak = await aksesUntuk(ctx.userId, ctx.allRoles);
  if (keys.some((k) => cukup(ak[k] ?? "none", perlu))) return ctx;
  throw new ForbiddenError(perlu === "manage" ? "Akses menu ini hanya lihat." : "Tidak ada akses ke menu ini.");
}

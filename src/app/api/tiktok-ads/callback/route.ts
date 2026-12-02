import { NextResponse, type NextRequest } from "next/server";
import { requireChannel } from "@/server/auth/rbac";
import { simpanKodeTiktok } from "@/server/tiktok-ads";
import { lupa } from "@/server/inbox-satu";

/** Balikan izin TikTok for Business (?auth_code&state) → simpan token → kembali ke Iklan. */
export async function GET(req: NextRequest) {
  const ctx = await requireChannel();
  const p = req.nextUrl.searchParams;
  const code = p.get("auth_code") ?? p.get("code");
  const state = req.cookies.get("ttads_state")?.value;
  if (!state || state !== p.get("state")) return new NextResponse("Sesi login kedaluwarsa, ulangi Sambungkan TikTok.", { status: 400 });
  if (!code) return new NextResponse("Izin TikTok dibatalkan.", { status: 400 });
  try {
    await simpanKodeTiktok(code, ctx.userId);
  } catch (e) {
    return new NextResponse(e instanceof Error ? e.message : "Gagal menyambungkan TikTok.", { status: 400 });
  }
  lupa("iklan:");
  const res = NextResponse.redirect(new URL("/channel/iklan", process.env.APP_URL || req.url));
  res.cookies.delete({ name: "ttads_state", path: "/api/tiktok-ads" });
  return res;
}

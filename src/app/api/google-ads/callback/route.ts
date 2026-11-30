import { NextResponse, type NextRequest } from "next/server";
import { requireChannel } from "@/server/auth/rbac";
import { simpanKodeGoogle } from "@/server/google-ads";
import { lupa } from "@/server/inbox-satu";

/** Balikan OAuth Google → simpan refresh token → kembali ke Iklan → Google. */
export async function GET(req: NextRequest) {
  const ctx = await requireChannel();
  const p = req.nextUrl.searchParams;
  const back = (q: string) => NextResponse.redirect(new URL(`/channel/iklan?p=GOOGLE&${q}`, process.env.APP_URL || req.url));
  const state = req.cookies.get("gads_state")?.value;
  if (!state || state !== p.get("state")) return back("gerr=" + encodeURIComponent("Sesi login kedaluwarsa, coba lagi."));
  if (!p.get("code")) return back("gerr=" + encodeURIComponent(p.get("error") || "Izin dibatalkan."));
  try {
    await simpanKodeGoogle(p.get("code")!, ctx.userId);
  } catch (e) {
    return back("gerr=" + encodeURIComponent(e instanceof Error ? e.message : "Gagal."));
  }
  lupa("iklan:"); // dashboard Iklan langsung pakai sambungan baru
  const res = NextResponse.redirect(new URL("/channel/iklan", process.env.APP_URL || req.url));
  res.cookies.delete({ name: "gads_state", path: "/api/google-ads" });
  return res;
}

import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { requireChannel } from "@/server/auth/rbac";
import { tiktokAdsSiap, tiktokAuthUrl } from "@/server/tiktok-ads";

/** Tombol "Sambungkan TikTok" → halaman izin TikTok for Business. */
export async function GET() {
  await requireChannel();
  const err = tiktokAdsSiap();
  if (err) return new NextResponse(err, { status: 400 });
  const state = randomBytes(16).toString("hex");
  const res = NextResponse.redirect(tiktokAuthUrl(state));
  res.cookies.set("ttads_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/tiktok-ads" });
  return res;
}

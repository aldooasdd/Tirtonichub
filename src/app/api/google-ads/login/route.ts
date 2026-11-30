import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { requireChannel } from "@/server/auth/rbac";
import { googleAdsSiap, googleAuthUrl } from "@/server/google-ads";

/** Tombol "Sambungkan Google" → halaman izin Google (scope adwords). */
export async function GET() {
  await requireChannel();
  const err = googleAdsSiap();
  if (err) return new NextResponse(err, { status: 400 });
  const state = randomBytes(16).toString("hex");
  const res = NextResponse.redirect(googleAuthUrl(state));
  res.cookies.set("gads_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/google-ads" });
  return res;
}

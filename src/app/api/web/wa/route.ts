import { NextRequest } from "next/server";
import { sendGowa } from "@/server/wa";
import { gowaAkun } from "@/server/gowa-inbox";

export const dynamic = "force-dynamic";

// tirtonic.com: kirim WA lewat nomor Tirtonichub (GOWA di PC server), mis. notifikasi pelayanan senar.
// Body {phone, message, akun?}. akun "cs" = nomor Customer Care (akun GOWA_INBOX berlabel Customer Care), selain itu nomor Tirtonichub. Kunci x-points-secret. 200 {ok:true} = terkirim; 502 = GOWA gagal (web fallback ke n8n).
export async function POST(req: NextRequest) {
  const secret = process.env.POINTS_API_SECRET;
  if (!secret || req.headers.get("x-points-secret") !== secret) return new Response("Unauthorized", { status: 401 });
  const body = (await req.json().catch(() => null)) as { phone?: unknown; message?: unknown; akun?: unknown } | null;
  const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
  const message = typeof body?.message === "string" ? body.message : "";
  if (!/^\+?\d{8,16}$/.test(phone) || !message.trim() || message.length > 4000) return Response.json({ ok: false, error: "phone/message tidak valid" }, { status: 400 });
  const cs = body?.akun === "cs" ? gowaAkun().find((a) => /customer\s*care/i.test(a.label)) : null;
  if (body?.akun === "cs" && !cs) return Response.json({ ok: false, error: "akun Customer Care belum diatur" }, { status: 502 });
  const ok = await sendGowa(phone, message, cs ? { base: cs.base, auth: cs.auth } : undefined);
  return Response.json({ ok }, { status: ok ? 200 : 502 });
}

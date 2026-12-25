import { NextRequest } from "next/server";
import { sendGowa } from "@/server/wa";

export const dynamic = "force-dynamic";

// tirtonic.com: kirim WA lewat nomor Tirtonichub (GOWA di PC server), mis. notifikasi pelayanan senar.
// Body {phone, message}. Kunci x-points-secret. 200 {ok:true} = terkirim; 502 = GOWA gagal (web fallback ke n8n).
export async function POST(req: NextRequest) {
  const secret = process.env.POINTS_API_SECRET;
  if (!secret || req.headers.get("x-points-secret") !== secret) return new Response("Unauthorized", { status: 401 });
  const body = (await req.json().catch(() => null)) as { phone?: unknown; message?: unknown } | null;
  const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
  const message = typeof body?.message === "string" ? body.message : "";
  if (!/^\+?\d{8,16}$/.test(phone) || !message.trim() || message.length > 4000) return Response.json({ ok: false, error: "phone/message tidak valid" }, { status: 400 });
  const ok = await sendGowa(phone, message);
  return Response.json({ ok }, { status: ok ? 200 : 502 });
}

import { NextRequest } from "next/server";
import { notifyBosses } from "@/server/notify";

// tirtonic.com memberi tahu: pembeli mengajukan refund → lonceng notifikasi bos. Kunci x-points-secret.
export async function POST(req: NextRequest) {
  const secret = process.env.POINTS_API_SECRET;
  if (!secret || req.headers.get("x-points-secret") !== secret) return new Response("Unauthorized", { status: 401 });
  const b = (await req.json().catch(() => null)) as { invoice?: string; nama?: string; total?: number } | null;
  if (!b?.invoice) return Response.json({ ok: false });
  const rp = "Rp " + new Intl.NumberFormat("id-ID").format(Number(b.total) || 0);
  await notifyBosses({ type: "request", title: `Refund ${b.invoice} menunggu ACC`, body: `${String(b.nama ?? "").slice(0, 60)} · ${rp}`, link: "/channel/refund" });
  return Response.json({ ok: true });
}

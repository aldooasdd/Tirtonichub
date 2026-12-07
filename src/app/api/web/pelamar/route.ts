import { NextRequest, after } from "next/server";
import { notifyRole } from "@/server/notify";
import { analisisPelamar } from "@/server/rekrutmen-ai";
import { JALUR_LABEL } from "@/lib/rekrutmen";

// tirtonic.com: pelamar selesai assessment → analisis AI di latar → lonceng HR. Kunci x-points-secret.
export async function POST(req: NextRequest) {
  const secret = process.env.POINTS_API_SECRET;
  if (!secret || req.headers.get("x-points-secret") !== secret) return new Response("Unauthorized", { status: 401 });
  const b = (await req.json().catch(() => null)) as { id?: string } | null;
  if (!b?.id) return Response.json({ ok: false });
  const id = b.id.slice(0, 40);
  after(async () => {
    const link = `/hr/rekrutmen/${id}`;
    try {
      const ai = await analisisPelamar(id);
      const top = ai.skor[0];
      await notifyRole("HR", { type: "info", title: "Pelamar baru selesai assessment", body: `Paling cocok: ${JALUR_LABEL[top?.posisi] ?? "-"} (${top?.nilai ?? 0}/100)`, link });
    } catch (e) {
      console.error("analisis pelamar", id, e);
      await notifyRole("HR", { type: "info", title: "Pelamar baru selesai assessment", body: "Analisis AI gagal, klik Analisis AI di detail pelamar.", link }).catch(() => null);
    }
  });
  return Response.json({ ok: true });
}

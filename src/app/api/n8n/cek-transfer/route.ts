import { NextResponse, type NextRequest } from "next/server";
import { balasanTransfer } from "@/server/chat-order";

/** n8n: balasan WA Direksi Yupi ({phone, text}) → setujui cek transfer. Header x-n8n-secret = N8N_HUB_SECRET. */
export async function POST(req: NextRequest) {
  const secret = process.env.N8N_HUB_SECRET;
  if (!secret || req.headers.get("x-n8n-secret") !== secret) return NextResponse.json({ ok: false, hasil: "secret salah / N8N_HUB_SECRET belum diisi" }, { status: 401 });
  const { phone, text } = (await req.json().catch(() => ({}))) as { phone?: string; text?: string };
  const hasil = await balasanTransfer(String(phone ?? ""), String(text ?? ""));
  return NextResponse.json({ ok: true, hasil: hasil ?? "diabaikan: bukan balasan \"masuk\"" });
}

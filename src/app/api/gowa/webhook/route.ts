import { NextResponse, type NextRequest } from "next/server";
import { sahMeta, simpanPesan } from "@/server/meta-inbox";
import { parseGowa, simpanMediaGowa } from "@/server/gowa-inbox";
import { balasanWa } from "@/server/pos-approval";
import { balasanTransfer } from "@/server/chat-order";
import { balasanGrup } from "@/server/marketplace/nota-online";

/** Pesan WA dari GOWA (instance ke-?akun=n) → Inbox; ?akun=otp → persetujuan kasir. Ditandatangani GOWA_WEBHOOK_SECRET (X-Hub-Signature-256). */
export async function POST(req: NextRequest) {
  const akun = req.nextUrl.searchParams.get("akun") ?? "1";
  const body = await req.text();
  if (!sahMeta(body, req.headers.get("x-hub-signature-256"), process.env.GOWA_WEBHOOK_SECRET ?? "")) return new NextResponse("bad signature", { status: 401 });
  try {
    const p = JSON.parse(body);
    const ev = parseGowa(p, akun);
    // ?akun=otp = nomor berita/OTP (GOWA_URL): hanya untuk balasan "setuju"/"tolak" persetujuan kasir, tidak masuk Inbox.
    if (akun === "otp") {
      if (await balasanGrup(p)) return NextResponse.json({ ok: true }); // reply nama cabang di grup online order
      if (ev?.dir === "in" && !(await balasanWa(ev.contactId, ev.text)) && (await balasanTransfer(ev.contactId, ev.text)) === null) console.log("gowa otp: balasan tak cocok", ev.contactId, ev.text.slice(0, 40));
      return NextResponse.json({ ok: true });
    }
    if (ev?.mediaUrl) ev.mediaUrl = (await simpanMediaGowa(akun, ev.mediaUrl)) ?? undefined;
    if (ev) await simpanPesan([ev]);
    else if (!p?.event || p.event === "message") console.log("gowa webhook dilewati:", body.slice(0, 300)); // bantu cek format versi GOWA
  } catch (e) {
    console.error("gowa webhook", e);
    return new NextResponse("error", { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

import { NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { prisma } from "@/server/db";
import { TOK_RE } from "@/server/studio/share-link";
import { rateLimit } from "@/server/rate-limit";
import { multipartFinish, multipartPart, multipartStart } from "@/server/storage";

export const dynamic = "force-dynamic";

// Unggah file form after sales (publik, kunci = tok link). Bertahap: start → part (≤ 8 MB, lewat Cloudflare) → finish.
// Kunci nota/as/<tok>/… → /api/file wajib login (hanya tim yang bisa lihat).
const MAKS = 600 * 1024 * 1024; // video unboxing HP ± beberapa ratus MB
const EXT = /^(jpe?g|png|webp|heic|heif|mp4|mov|webm|m4v|3gp|pdf)$/i;

export async function POST(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const tok = p.get("tok") ?? "";
  if (!TOK_RE.test(tok) || !rateLimit(`asup:${tok}`, 600, 3600)) return Response.json({ error: "Tautan tidak valid" }, { status: 400 });
  const r = await prisma.afterSales.findUnique({ where: { tok }, select: { status: true } });
  if (r?.status !== "LINK") return Response.json({ error: "Form sudah dikirim / tidak berlaku" }, { status: 400 });
  const step = p.get("step");

  if (step === "start") {
    const b = (await req.json().catch(() => null)) as { name?: string; type?: string; size?: number } | null;
    const ext = (b?.name ?? "").split(".").pop() ?? "";
    if (!EXT.test(ext)) return Response.json({ error: "Format file tidak didukung" }, { status: 400 });
    if (!b?.size || b.size > MAKS) return Response.json({ error: "File terlalu besar (maks 600 MB)" }, { status: 400 });
    const key = `nota/as/${tok}/${Date.now()}-${randomBytes(6).toString("hex")}.${ext.toLowerCase()}`;
    const uploadId = await multipartStart(key, b.type || "application/octet-stream");
    return Response.json({ key, uploadId });
  }

  const key = p.get("key") ?? "";
  const uploadId = p.get("uploadId") ?? "";
  if (!key.startsWith(`nota/as/${tok}/`) || key.includes("..") || !uploadId) return Response.json({ error: "Kunci tidak valid" }, { status: 400 });

  if (step === "part") {
    const n = Number(p.get("n"));
    if (!Number.isInteger(n) || n < 1 || n > 100) return Response.json({ error: "Bagian tidak valid" }, { status: 400 });
    const body = Buffer.from(await req.arrayBuffer());
    if (!body.length || body.length > 9 * 1024 * 1024) return Response.json({ error: "Bagian terlalu besar" }, { status: 400 });
    return Response.json({ etag: await multipartPart(key, uploadId, n, body) });
  }

  if (step === "finish") {
    const b = (await req.json().catch(() => null)) as { parts?: { n: number; etag: string }[] } | null;
    if (!b?.parts?.length) return Response.json({ error: "Bagian kosong" }, { status: 400 });
    await multipartFinish(key, uploadId, b.parts);
    return Response.json({ key });
  }
  return Response.json({ error: "step?" }, { status: 400 });
}

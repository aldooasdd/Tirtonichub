// Foto konten Status WA lewat Hub (same-origin) supaya canvas di browser bisa diunduh jadi PNG.
// Hanya foto yang tersimpan di StatusItem: File Master ("fm:<key>") atau URL foto produk (anti-SSRF: URL bukan dari request).
import { prisma } from "@/server/db";
import { requireAuth } from "@/server/auth/rbac";
import { getObject } from "@/server/storage";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAuth();
  const { id } = await params;
  const it = await prisma.statusItem.findUnique({ where: { id }, select: { foto: true } });
  const foto = it?.foto;
  if (!foto) return new Response("not found", { status: 404 });
  const head = { "cache-control": "private, max-age=86400" };
  if (foto.startsWith("fm:")) {
    const buf = await getObject(foto.slice(3)).catch(() => null);
    return buf ? new Response(new Uint8Array(buf), { headers: { ...head, "content-type": "image/jpeg" } }) : new Response("not found", { status: 404 });
  }
  if (!foto.startsWith("https://")) return new Response("not found", { status: 404 });
  const r = await fetch(foto, { signal: AbortSignal.timeout(15000) }).catch(() => null);
  const type = r?.headers.get("content-type") ?? "";
  if (!r?.ok || !type.startsWith("image/")) return new Response("not found", { status: 404 });
  return new Response(r.body, { headers: { ...head, "content-type": type } });
}

import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/server/db";
import { putObject } from "@/server/storage";
import { kunciFoto, type StatusCctv } from "@/lib/cctv";

// Dipanggil robot `cctv` (kontainer di server yang sama) tiap menit. Header: Authorization: Bearer CCTV_TOKEN.
type Body = {
  status: { login: boolean; pesan?: string };
  layar?: string; // screenshot halaman login Bardi (JPEG base64), saat belum login
  menit?: { kamera: string; at: string; maks: number; rata: number }[];
  foto?: Record<string, string>; // kamera → gambar terakhir (JPEG base64)
};

function sah(req: Request) {
  const t = process.env.CCTV_TOKEN;
  const h = req.headers.get("authorization") ?? "";
  if (!t || !h.startsWith("Bearer ")) return false;
  const a = Buffer.from(h.slice(7)), b = Buffer.from(t);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!sah(req)) return new Response("Unauthorized", { status: 401 });
  const b = (await req.json()) as Body;
  const jpg = (s: string) => Buffer.from(s.replace(/^data:image\/\w+;base64,/, ""), "base64");
  if (b.layar) await putObject(kunciFoto("login"), jpg(b.layar), "image/jpeg");
  for (const [k, v] of Object.entries(b.foto ?? {})) await putObject(kunciFoto(k), jpg(v), "image/jpeg");
  for (const m of b.menit ?? []) {
    const data = { maks: Math.round(m.maks), rata: m.rata };
    await prisma.cctvMenit.upsert({ where: { kamera_at: { kamera: m.kamera, at: new Date(m.at) } }, create: { kamera: m.kamera, at: new Date(m.at), ...data }, update: data });
  }
  const status: StatusCctv = { at: new Date().toISOString(), login: b.status.login, pesan: b.status.pesan ?? null, kamera: Object.keys(b.foto ?? {}) };
  await prisma.akSetting.upsert({ where: { key: "cctv:status" }, create: { key: "cctv:status", value: JSON.stringify(status) }, update: { value: JSON.stringify(status) } });
  return Response.json({ ok: true });
}

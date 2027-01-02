import { NextRequest } from "next/server";
import { prisma } from "@/server/db";
import { StudioError } from "@/server/studio/store";
import { guarded, ok } from "@/server/studio/http";
import { generateCaption, saveDraft, taskSource } from "@/server/media/caption";
import type { Category, ContentType, Language } from "@/lib/media/caption/rules";

// Caption Instagram (Tirtonic Caption Generator) untuk Studio. Hanya admin & Admin 2 (sama dengan jadwal tayang).
// GET ?taskId=…  → riwayat draf kartu (10 terbaru)
// GET ?summary=1 → draf terbaru per kartu (45 hari) untuk Antrean caption
// POST {taskId?, rawText, productName?, contentType?, category?, language?, referenceText?, revise?} → buat caption + simpan draf
// Tidak pernah memposting ke Instagram; caption final disimpan Studio ke kartu (tasks.caption) seperti biasa.

const TYPES: ContentType[] = ["product_photo", "product_video", "review_video", "event"];
const CATS: Category[] = ["shoes", "bags", "rackets", "other"];
const LANGS: Language[] = ["id", "en"];
const pick = <T extends string>(v: unknown, list: T[]) => (list.includes(v as T) ? (v as T) : undefined);
const s = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const draftOut = (d: { id: string; taskId: string | null; auto: boolean; caption: string; warnings: string[]; chars: number; status: string; contentType: string; language: string; promptVersion: string; createdAt: Date; userId: string | null }) => ({
  id: d.id,
  taskId: d.taskId,
  auto: d.auto,
  caption: d.caption,
  warnings: d.warnings,
  chars: d.chars,
  status: d.status,
  contentType: d.contentType,
  language: d.language,
  promptVersion: d.promptVersion,
  at: d.createdAt.getTime(),
  by: d.userId,
});

export async function GET(req: NextRequest) {
  return guarded(async (u) => {
    if (!u.staff) throw new StudioError("permission-denied", "Hanya admin yang bisa melihat draf caption.");
    const q = req.nextUrl.searchParams;
    const taskId = q.get("taskId");
    if (taskId) {
      const rows = await prisma.captionDraft.findMany({ where: { taskId }, orderBy: { createdAt: "desc" }, take: 10 });
      const names = await userNames(rows.map((r) => r.userId));
      return ok({ ok: true, drafts: rows.map((r) => ({ ...draftOut(r), byName: r.userId ? names.get(r.userId) ?? "" : "Otomatis" })) });
    }
    if (q.get("summary")) {
      const rows = await prisma.captionDraft.findMany({
        where: { taskId: { not: null }, createdAt: { gte: new Date(Date.now() - 45 * 864e5) } },
        orderBy: { createdAt: "desc" },
        distinct: ["taskId"],
        take: 500,
      });
      return ok({ ok: true, drafts: rows.map(draftOut) });
    }
    throw new StudioError("invalid-argument", "Parameter tidak dikenal.");
  });
}

async function userNames(ids: (string | null)[]) {
  const list = [...new Set(ids.filter((x): x is string => !!x))];
  if (!list.length) return new Map<string, string>();
  const us = await prisma.user.findMany({ where: { id: { in: list } }, select: { id: true, fullName: true, nickname: true } });
  return new Map(us.map((x) => [x.id, x.nickname || x.fullName]));
}

export async function POST(req: NextRequest) {
  return guarded(async (u) => {
    if (!u.staff) throw new StudioError("permission-denied", "Hanya admin yang bisa membuat caption.");
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b) throw new StudioError("invalid-argument", "Permintaan tidak valid.");
    const taskId = s(b.taskId, 40) || null;
    const src = taskId ? await taskSource(taskId) : null;
    if (taskId && !src) throw new StudioError("not-found", "Kartu tidak ditemukan.");
    const rev = b.revise && typeof b.revise === "object" ? (b.revise as Record<string, unknown>) : null;
    const input = {
      rawText: s(b.rawText, 6000),
      productName: s(b.productName, 200) || src?.productName || "",
      contentType: pick(b.contentType, TYPES),
      category: pick(b.category, CATS),
      language: pick(b.language, LANGS),
      referenceText: [src?.referenceText ?? "", s(b.referenceText, 6000)].filter(Boolean).join("\n\n"),
      studioType: src?.studioType,
      studioCat: src?.studioCat,
      revise: rev ? { previous: s(rev.previous, 3000), instruction: s(rev.instruction, 600) } : null,
    };
    const out = await generateCaption(input);
    const logged = { rawText: input.rawText, productName: input.productName, contentType: input.contentType ?? null, category: input.category ?? null, language: input.language ?? null, revise: input.revise, referenceChars: input.referenceText.length };
    if (!out.ok) {
      if (taskId && (out.code === "need-source" || out.code === "ai-fail")) await saveDraft({ taskId, userId: u.userId, auto: false, input: logged, failure: out });
      return ok({ ok: false, code: out.code, message: out.message });
    }
    const d = await saveDraft({ taskId, userId: u.userId, auto: false, input: logged, result: out.result });
    return ok({ ok: true, draftId: d.id, ...out.result });
  });
}

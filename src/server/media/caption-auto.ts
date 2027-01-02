// Draf caption otomatis: kartu yang masuk Ready (Foto IG, Video produk, Video review, Video event, Video IDCC)
// dan belum punya caption dibuatkan draf sekali oleh AI. Dipanggil pushTick tiap menit, tidak ditunggu.
// Caption hasil AI hanya mengisi kartu yang caption-nya masih kosong; caption buatan tim tidak pernah ditimpa.
// Matikan dengan CAPTION_AUTO=0 di .env server.
import { prisma } from "@/server/db";
import { isExpired, pausedOf } from "@/lib/media/card";
import { generateCaption, saveDraft, taskSource } from "./caption";

export const AUTO_TYPES = ["igf", "vpr", "vrv", "evt", "idc"];
const PER_TICK = 2;
const g = globalThis as { __capAuto?: boolean; __capFail?: Map<string, number> };

const wibToday = (now: Date) => new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);

type Cand = { id: string; type: string; status: string; caption: string | null; extra: unknown; createdAt: Date };
/** Kartu yang layak dibuatkan draf otomatis (murni; diuji). */
export function autoEligible(t: Cand, today: string, drafted: Set<string>): boolean {
  if (t.status !== "Ready" || !AUTO_TYPES.includes(t.type) || (t.caption ?? "").trim() || drafted.has(t.id)) return false;
  const ex = (t.extra && typeof t.extra === "object" ? t.extra : {}) as Record<string, unknown>;
  if (ex.suspendedAt || ex.mergedInto) return false;
  return !isExpired({ createdAt: t.createdAt.toISOString(), pausedMs: pausedOf(ex) } as unknown as Parameters<typeof isExpired>[0], today);
}

export async function runCaptionAuto(now = new Date()) {
  if (process.env.CAPTION_AUTO === "0" || !process.env.ANTHROPIC_API_KEY || g.__capAuto) return;
  g.__capAuto = true;
  void work(now)
    .catch((e) => console.error("[caption-auto]", e))
    .finally(() => {
      g.__capAuto = false;
    });
}

async function work(now: Date) {
  const fail = (g.__capFail ??= new Map());
  const rows = await prisma.mediaTask.findMany({
    where: { status: "Ready", type: { in: AUTO_TYPES }, OR: [{ caption: null }, { caption: "" }], updatedAt: { gte: new Date(now.getTime() - 21 * 864e5) } },
    select: { id: true, type: true, status: true, caption: true, extra: true, createdAt: true },
    orderBy: { updatedAt: "desc" },
    take: 40,
  });
  if (!rows.length) return;
  const done = await prisma.captionDraft.findMany({ where: { auto: true, taskId: { in: rows.map((r) => r.id) } }, select: { taskId: true } });
  const drafted = new Set(done.map((d) => d.taskId!));
  const today = wibToday(now);
  const list = rows.filter((t) => autoEligible(t, today, drafted) && now.getTime() - (fail.get(t.id) ?? 0) > 15 * 60_000).slice(0, PER_TICK);
  for (const t of list) {
    const src = await taskSource(t.id);
    if (!src) continue;
    const input = { rawText: "", productName: src.productName, referenceText: src.referenceText, studioType: src.studioType, studioCat: src.studioCat };
    const out = await generateCaption(input);
    const logged = { rawText: "", productName: src.productName, auto: true, referenceChars: src.referenceText.length };
    if (!out.ok) {
      if (out.code === "ai-fail" || out.code === "ai-off") {
        fail.set(t.id, now.getTime()); // coba lagi 15 menit kemudian, tanpa mencatat draf
        continue;
      }
      await saveDraft({ taskId: t.id, userId: null, auto: true, input: logged, failure: out }); // mis. video review tanpa brief/skrip
      continue;
    }
    await saveDraft({ taskId: t.id, userId: null, auto: true, input: logged, result: out.result });
    // Isi kartu hanya bila caption masih kosong (tim bisa saja sudah menulis sendiri selama AI bekerja).
    await prisma.mediaTask.updateMany({ where: { id: t.id, OR: [{ caption: null }, { caption: "" }] }, data: { caption: out.result.caption } });
  }
}

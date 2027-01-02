// Tirtonic Caption Generator (TIRTONIC_CAPTION_SPEC.md): resolusi input → cek bahan → Claude (JSON terstruktur)
// → validasi → footer resmi dari aplikasi → cek panjang. Tidak pernah memposting ke Instagram.
// Butuh ANTHROPIC_API_KEY di .env server (sama dengan baca foto & berita pagi). Model: CAPTION_MODEL (opsional).
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { prisma } from "@/server/db";
import { FEW_SHOT, MAX_CHARS, PROMPT_VERSION, SYSTEM_PROMPT, type Category, type ContentType, type Language } from "@/lib/media/caption/rules";
import { resolveInput, type ResolveInput } from "@/lib/media/caption/parse";
import { bodyBudget, composeCaption, countChars, normalizeCreative, statusCheck, type CaptionCreative } from "@/lib/media/caption/compose";
import { buildUserMessage, checkSources } from "@/lib/media/caption/prompt";
import { plainText } from "@/lib/media/script";
import { BRIEF_DEFAULT } from "@/server/studio/brief-master";

const Creative = z.object({
  headline: z.string().describe("Hook singkat, boleh huruf kapital Unicode bold dan emoji."),
  paragraphs: z.array(z.string()).describe("1–3 paragraf singkat."),
  cta: z.string().describe("Ajakan singkat."),
  hashtags: z.array(z.string()).describe("4–5 hashtag relevan, #TIRTONIC pertama."),
  warnings: z.array(z.string()).describe("Peringatan untuk tim (kosong bila tidak ada)."),
});

export type CaptionRequest = ResolveInput & { revise?: { previous: string; instruction: string } | null };
export type CaptionResult = {
  caption: string;
  contentType: ContentType;
  category: Category;
  language: Language;
  warnings: string[];
  characterCount: number;
  overBudget: boolean;
  promptVersion: string;
  model: string;
};
export type CaptionOutcome =
  | { ok: true; result: CaptionResult }
  | { ok: false; code: "conflict" | "need-choice" | "need-source" | "ai-off" | "ai-fail"; message: string };

const MODEL = () => process.env.CAPTION_MODEL || "claude-opus-5-6";
const FALLBACK_MODEL = "claude-opus-5-5"; // model yang sudah dipakai fitur AI lain di server ini

async function askModel(client: Anthropic, model: string, user: string): Promise<{ creative: Partial<CaptionCreative>; model: string }> {
  const res = await client.beta.messages.parse({
    model,
    max_tokens: 16000,
    output_config: { effort: "medium", format: betaZodOutputFormat(Creative) },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: `${SYSTEM_PROMPT}\n\n${FEW_SHOT}`,
    messages: [{ role: "user", content: user }],
  });
  if (res.stop_reason === "refusal") throw new CaptionAiError("AI menolak membuat caption dari bahan ini. Periksa bahannya.");
  if (res.stop_reason === "max_tokens") throw new CaptionAiError("Jawaban AI terpotong. Coba lagi.");
  if (!res.parsed_output) throw new CaptionAiError("Format jawaban AI tidak valid. Coba lagi.");
  return { creative: res.parsed_output, model: res.model || model };
}
class CaptionAiError extends Error {}

/** Satu panggilan model dengan penanganan kesalahan; model utama ditolak (400) → coba model cadangan sekali. */
async function callAi(user: string): Promise<{ creative: Partial<CaptionCreative>; model: string }> {
  const client = new Anthropic();
  const once = async (model: string) => {
    try {
      return await askModel(client, model, user);
    } catch (e) {
      if (e instanceof SyntaxError) return await askModel(client, model, user); // JSON rusak: ulangi sekali
      throw e;
    }
  };
  try {
    return await once(MODEL());
  } catch (e) {
    if (e instanceof Anthropic.BadRequestError && MODEL() !== FALLBACK_MODEL) {
      console.error("[caption] model utama ditolak, pakai cadangan:", e.message);
      return await once(FALLBACK_MODEL);
    }
    throw e;
  }
}

function aiFail(e: unknown): CaptionOutcome {
  if (e instanceof CaptionAiError) return { ok: false, code: "ai-fail", message: e.message };
  if (e instanceof Anthropic.AuthenticationError) return { ok: false, code: "ai-off", message: "Kunci AI di server tidak valid." };
  if (e instanceof Anthropic.RateLimitError) return { ok: false, code: "ai-fail", message: "Layanan AI sedang sibuk. Coba lagi sebentar." };
  if (e instanceof Anthropic.APIError) {
    console.error("[caption]", e.status, e.message);
    return { ok: false, code: "ai-fail", message: "AI gagal membuat caption. Coba lagi." };
  }
  console.error("[caption]", e);
  return { ok: false, code: "ai-fail", message: "AI gagal membuat caption. Coba lagi." };
}

/** Buat satu caption. Tidak menyimpan apa pun (lihat saveDraft). */
type AiFn = (user: string) => Promise<{ creative: Partial<CaptionCreative>; model: string }>;
export async function generateCaption(req: CaptionRequest, deps: { ai?: AiFn } = {}): Promise<CaptionOutcome> {
  const r = resolveInput(req);
  if (r.conflicts.length) return { ok: false, code: "conflict", message: r.conflicts.join(" ") };
  if (r.needChoice || !r.contentType) return { ok: false, code: "need-choice", message: "Pilih jenis konten dulu (foto produk, video produk, video review, atau video event)." };
  const type = r.contentType;
  const productName = (req.productName || "").trim().slice(0, 200);
  const reference = (req.referenceText || "").trim();
  const src = checkSources(type, productName, r.body, reference);
  if (!src.ok) return { ok: false, code: "need-source", message: src.message };
  const ai$ = deps.ai ?? callAi;
  if (!deps.ai && !process.env.ANTHROPIC_API_KEY) return { ok: false, code: "ai-off", message: "AI caption belum disiapkan di server (ANTHROPIC_API_KEY)." };

  const status = statusCheck([productName, r.body, reference].join("\n"));
  const warnings = [...src.warnings, ...(status.warning ? [status.warning] : [])];
  let retryShorter = false;
  let last: CaptionResult | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const budget = bodyBudget(type, r.category, ["#TIRTONIC", "#XXXXXXXXXXXX", "#XXXXXXXXXXXX", "#XXXXXXXXXXXX", "#XXXXXXXXXXXX"], status.approved);
    const user = buildUserMessage({ contentType: type, category: r.category, language: r.language, productName, body: r.body, reference, maxBodyChars: Math.min(1100, budget - 60), revise: req.revise, retryShorter });
    let ai;
    try {
      ai = await ai$(user);
    } catch (e) {
      return aiFail(e);
    }
    const n = normalizeCreative(ai.creative);
    if (!n.creative.headline && !n.creative.paragraphs.length) return { ok: false, code: "ai-fail", message: "AI tidak menghasilkan isi caption. Coba lagi." };
    const caption = composeCaption(n.creative, type, r.category, status.approved);
    const chars = countChars(caption);
    last = {
      caption,
      contentType: type,
      category: r.category,
      language: r.language,
      warnings: [...new Set([...warnings, ...n.warnings, ...n.creative.warnings])],
      characterCount: chars,
      overBudget: chars > MAX_CHARS,
      promptVersion: PROMPT_VERSION,
      model: ai.model,
    };
    if (!last.overBudget) break;
    retryShorter = true; // terlalu panjang: minta versi ringkas sekali, footer tetap utuh
  }
  if (last!.overBudget) last!.warnings.push(`Caption ${last!.characterCount} karakter, melebihi ${MAX_CHARS}. Ringkas body sebelum dipakai (footer jangan dipotong).`);
  return { ok: true, result: last! };
}

// ── Bahan dari kartu Tirtonic Studio ──

const lbl = (list: { id: string; l: string }[], id: string) => (id ? list.find((x) => x.id === id)?.l ?? "" : "");
const str = (v: unknown) => (v == null ? "" : String(v).trim());

export type TaskSource = { taskId: string; studioType: string; studioCat: string | null; productName: string; referenceText: string; status: string; caption: string };

/** Kumpulkan bahan caption dari kartu: data barang, deskripsi, catatan, Content Brief, dan Script Konten. */
export async function taskSource(taskId: string): Promise<TaskSource | null> {
  const t = await prisma.mediaTask.findUnique({ where: { id: taskId }, include: { item: true } });
  if (!t) return null;
  const ex = (t.extra && typeof t.extra === "object" ? t.extra : {}) as Record<string, unknown>;
  const itEx = (t.item?.extra && typeof t.item.extra === "object" ? t.item.extra : {}) as Record<string, unknown>;
  const parts: string[] = [];
  const name = str(t.item?.name) || str(t.title);
  const facts = [
    `Barang: ${name}`,
    t.item?.color ? `Warna: ${t.item.color}` : "",
    t.item?.gender ? `Gender ukuran: ${({ men: "Men", women: "Women", unisex: "Unisex" } as Record<string, string>)[t.item.gender] ?? t.item.gender}` : "",
    t.cat ? `Kategori toko: ${t.cat}` : "",
    t.title && t.title !== name ? `Judul konten: ${t.title}` : "",
  ].filter(Boolean);
  parts.push(facts.join("\n"));
  const desc = str(t.srcDesc) || str(itEx.desc);
  if (desc) parts.push(`Deskripsi barang:\n${desc.slice(0, 4000)}`);
  if (str(t.note)) parts.push(`Catatan kartu: ${str(t.note).slice(0, 600)}`);

  const brief = (ex.brief && typeof ex.brief === "object" ? ex.brief : null) as { ok?: { data?: Record<string, unknown> } | null; data?: Record<string, unknown> } | null;
  const bd = brief?.ok?.data ?? brief?.data ?? null;
  if (bd) {
    const cfg = BRIEF_DEFAULT;
    const b = [
      str(bd.pillar) ? `Content Pillar: ${str(bd.pillar)}` : "",
      lbl(cfg.km, str(bd.km)) ? `Key message: ${lbl(cfg.km, str(bd.km))}` : "",
      str(bd.message) ? `Detail key message: ${str(bd.message)}` : "",
      lbl(cfg.hk, str(bd.hk)) ? `Hook: ${lbl(cfg.hk, str(bd.hk))}` : "",
      str(bd.hook) ? `Naskah hook: ${str(bd.hook)}` : "",
      lbl(cfg.ct, str(bd.ct)) ? `CTA: ${lbl(cfg.ct, str(bd.ct))}` : "",
      str(bd.cta) ? `Teks CTA: ${str(bd.cta)}` : "",
      str(bd.direction) ? `Creative direction: ${str(bd.direction)}` : "",
    ].filter(Boolean);
    if (b.length) parts.push(`Content Brief${brief?.ok ? " (disetujui)" : " (draf)"}:\n${b.join("\n")}`);
  }
  const doc = await prisma.scriptDoc.findUnique({ where: { taskId }, select: { content: true } }).catch(() => null);
  const script = doc ? plainText(doc.content, 4000).trim() : "";
  if (script) parts.push(`Script Konten:\n${script}`);
  return { taskId, studioType: t.type, studioCat: t.cat, productName: name, referenceText: parts.join("\n\n"), status: t.status, caption: t.caption ?? "" };
}

/** Simpan hasil sebagai draf (riwayat). */
export async function saveDraft(d: { taskId: string | null; userId: string | null; auto: boolean; input: Record<string, unknown>; result?: CaptionResult; failure?: { code: string; message: string } }) {
  const r = d.result;
  return prisma.captionDraft.create({
    data: {
      taskId: d.taskId,
      userId: d.userId,
      auto: d.auto,
      input: d.input as object,
      contentType: r?.contentType ?? "",
      category: r?.category ?? "",
      language: r?.language ?? "",
      promptVersion: r?.promptVersion ?? PROMPT_VERSION,
      model: r?.model ?? "",
      caption: r?.caption ?? "",
      warnings: r ? r.warnings : d.failure ? [d.failure.message] : [],
      chars: r?.characterCount ?? 0,
      status: r ? "ok" : d.failure?.code ?? "ai-fail",
    },
  });
}

// Cari barang lewat foto: foto barang di toko → foto Produk Master yang paling mirip (CLIP, jalan di server, tanpa biaya API).
// Indeks = vektor per URL foto Produk Master, disimpan di MinIO supaya tidak dihitung ulang tiap deploy.
import { prisma } from "@/server/db";
import { getObject, putObject } from "@/server/storage";

const MODEL = "Xenova/clip-vit-base-patch32";
const KEY = "foto-mirip/clip-b32.json";
type Model = { proc: (img: unknown) => Promise<unknown>; vision: (x: unknown) => Promise<{ image_embeds: { data: Float32Array } }>; RawImage: { fromURL(u: string): Promise<unknown>; fromBlob(b: Blob): Promise<unknown> } };
const g = globalThis as { __fotoModel?: Promise<Model>; __fotoIdx?: Map<string, Float32Array>; __fotoJalan?: boolean; __fotoTotal?: number };

function model(): Promise<Model> {
  g.__fotoModel ??= (async (): Promise<Model> => {
    const t = await import("@huggingface/transformers");
    const proc = await t.AutoProcessor.from_pretrained(MODEL);
    const vision = await t.CLIPVisionModelWithProjection.from_pretrained(MODEL, { dtype: "q8", session_options: { intraOpNumThreads: 2 } } as never);
    return { proc: (img) => proc(img), vision: (x) => vision(x as never) as never, RawImage: t.RawImage as never };
  })().catch((e) => { g.__fotoModel = undefined; throw e; });
  return g.__fotoModel;
}

async function vektor(img: unknown): Promise<Float32Array> {
  const m = await model();
  const v = (await m.vision(await m.proc(img))).image_embeds.data;
  const n = Math.hypot(...v) || 1;
  return Float32Array.from(v, (x) => x / n);
}

async function indeks(): Promise<Map<string, Float32Array>> {
  if (g.__fotoIdx) return g.__fotoIdx;
  const idx = new Map<string, Float32Array>();
  try {
    const raw = JSON.parse((await getObject(KEY)).toString()) as Record<string, string>;
    for (const [u, b64] of Object.entries(raw)) idx.set(u, new Float32Array(new Uint8Array(Buffer.from(b64, "base64")).buffer));
  } catch { /* belum ada indeks */ }
  return (g.__fotoIdx = idx);
}

const simpan = (idx: Map<string, Float32Array>) =>
  putObject(KEY, Buffer.from(JSON.stringify(Object.fromEntries([...idx].map(([u, v]) => [u, Buffer.from(v.buffer).toString("base64")])))), "application/json");

/** Hitung vektor foto Produk Master yang belum ada. Dipanggil berkala dari instrumentation. */
export async function sinkronFoto(): Promise<void> {
  if (g.__fotoJalan) return;
  g.__fotoJalan = true;
  try {
    const idx = await indeks();
    const urls = (await prisma.marketplaceItem.findMany({
      where: { purgedAt: null, shopId: { not: "demo" }, image: { not: null } }, select: { image: true }, distinct: ["image"],
    })).map((i) => i.image!);
    g.__fotoTotal = urls.length;
    console.log(`[foto mirip] mulai: ${urls.length} foto, ${idx.size} sudah ada`);
    const baru = urls.filter((u) => !idx.has(u));
    const m = await model();
    let n = 0;
    for (const u of baru) {
      try {
        // fetch sendiri dengan batas waktu: CDN yang tak menjawab jangan sampai menggantung seluruh indeks.
        const r = await fetch(u, { signal: AbortSignal.timeout(15_000) });
        if (r.ok) idx.set(u, await vektor(await m.RawImage.fromBlob(await r.blob())));
      } catch { /* foto rusak / 404 / timeout: lewati */ }
      if (++n % 300 === 0) { await simpan(idx); console.log(`[foto mirip] ${n}/${baru.length}`); }
    }
    if (n) await simpan(idx);
    if (baru.length) console.log(`[foto mirip] ${n} foto baru, indeks ${idx.size}/${urls.length}`);
  } catch (e) {
    console.error("[foto mirip]", e);
  } finally {
    g.__fotoJalan = false;
  }
}

/** Foto (JPEG) → URL foto Produk Master paling mirip, urut skor. */
export async function fotoMirip(jpeg: Buffer, n = 12): Promise<{ urls: string[]; siap: number; total: number }> {
  const idx = await indeks();
  const m = await model();
  const q = await vektor(await m.RawImage.fromBlob(new Blob([new Uint8Array(jpeg)], { type: "image/jpeg" })));
  // ponytail: scan semua vektor (±7 rb × 512) per pencarian, cukup cepat; pakai pgvector kalau puluhan ribu.
  const skor = [...idx].map(([u, v]) => { let s = 0; for (let i = 0; i < v.length; i++) s += v[i] * q[i]; return [u, s] as const; });
  skor.sort((a, b) => b[1] - a[1]);
  return { urls: skor.slice(0, n).map(([u]) => u), siap: idx.size, total: g.__fotoTotal ?? idx.size };
}

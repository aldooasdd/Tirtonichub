"use server";

import { revalidatePath } from "next/cache";
import { requireMenu } from "@/server/auth/akses";
import { latihBot, simpanAturBot, tulisBalasan, type Balasan } from "@/server/bot-malam";

const jam = (v: FormDataEntryValue | null, d: string) => (/^\d{2}:\d{2}$/.test(String(v ?? "")) ? String(v) : d);

export async function simpanBot(fd: FormData) {
  await requireMenu("inbox");
  await simpanAturBot({
    ai: fd.get("ai") === "claude" ? "claude" : "openai",
    openaiModel: String(fd.get("openaiModel") ?? "").trim().slice(0, 80),
    aktif: fd.get("aktif") === "1",
    komentar: fd.get("komentar") === "1",
    mulai: jam(fd.get("mulai"), "21:00"),
    selesai: jam(fd.get("selesai"), "09:00"),
    gaya: String(fd.get("gaya") ?? "").slice(0, 20000),
    info: String(fd.get("info") ?? "").slice(0, 20000),
    contoh: String(fd.get("contoh") ?? "").slice(0, 40000),
  });
  revalidatePath("/channel/inbox/bot");
}

export async function latihBotAksi(): Promise<{ ok: boolean; message: string }> {
  await requireMenu("inbox");
  try {
    const r = await latihBot();
    revalidatePath("/channel/inbox/bot");
    return { ok: true, message: `Selesai belajar dari ${r.jumlahChat} chat.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Gagal." };
  }
}

/** Uji coba: tulis balasan untuk percakapan percobaan, tidak dikirim ke siapa pun. */
export async function ujiBot(riwayat: { dir: "in" | "out"; text: string; img?: string | null }[]): Promise<Balasan | { error: string }> {
  await requireMenu("inbox");
  try {
    return await tulisBalasan(riwayat.slice(-30).map((m) => ({ dir: m.dir === "out" ? "out" : "in", text: String(m.text).slice(0, 1000), img: m.dir !== "out" && typeof m.img === "string" && m.img.startsWith("data:image/") ? m.img : null })));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Gagal." };
  }
}

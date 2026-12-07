import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { webPelamar, JALUR_LABEL, type Pelamar, type Karakter } from "@/server/rekrutmen";

// Analisis karakter pelamar dengan Claude: jawaban pilihan situasi (tanpa jawaban benar) → gambaran karakter
// + skor kecocokan 0–100 per posisi. Hasil disimpan di Pelamar.ai (DB website) lewat /api/hub/pelamar.
// Dipanggil otomatis saat pelamar selesai tes (/api/web/pelamar) atau tombol "Analisis AI" di detail pelamar.

const POSISI = Object.keys(JALUR_LABEL);
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["ringkasan", "sifat", "kekuatan", "perhatian", "skor", "rekomendasi", "saranInterview"],
  properties: {
    ringkasan: { type: "string", description: "3–4 kalimat gambaran karakter kerja pelamar" },
    sifat: { type: "array", items: { type: "string" }, description: "3–6 sifat utama, masing-masing 1–3 kata" },
    kekuatan: { type: "array", items: { type: "string" } },
    perhatian: { type: "array", items: { type: "string" }, description: "hal yang perlu digali/diwaspadai" },
    skor: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["posisi", "nilai", "alasan"],
        properties: { posisi: { type: "string", enum: POSISI }, nilai: { type: "integer" }, alasan: { type: "string" } },
      },
    },
    rekomendasi: { type: "string", enum: POSISI },
    saranInterview: { type: "array", items: { type: "string" }, description: "3–5 pertanyaan interview untuk menggali" },
  },
} as const;

export type AnalisisAi = {
  ringkasan: string; sifat: string[]; kekuatan: string[]; perhatian: string[];
  skor: { posisi: string; nilai: number; alasan: string }[]; rekomendasi: string; saranInterview: string[];
  dibuat: string; model: string;
};

const PROMPT = (p: Pelamar, posisi: string, k: Karakter[]) => `Kamu membantu HR Tirtonic Tennis Store (toko perlengkapan tenis + jasa stringing, cabang Jogja/Solo/Semarang, juga jualan online).
Pelamar mengerjakan assessment karakter: semua soal pilihan situasi kerja TANPA jawaban benar. Tiap jawaban diberi label sifat.
Tugas: gambarkan karakter kerjanya dan beri skor kecocokan 0–100 untuk SETIAP posisi berikut:
- sales: Sales Associate (melayani & menjual di toko, shift termasuk akhir pekan)
- stringer: Stringer (pasang senar raket, teliti, konsultasi senar ke customer)
- order: Order Specialist (proses pesanan online, kemas, resi, komplain)
- media: Media / Content Creator (konten sosmed, foto/video)
- finance: Finance Staff (pencatatan, kas, laporan, menjaga kerahasiaan)

Dasarkan penilaian HANYA pada pola jawaban. Bersikap adil: tidak ada sifat yang mutlak buruk; jelaskan kecocokan, bukan menghakimi.
Skor 80+ = sangat cocok, 60–79 = cukup cocok, <60 = kurang cocok. Soal yang tidak dijawab jangan ditebak.
Tulis dalam Bahasa Indonesia yang singkat dan jelas untuk HR.

Pelamar melamar posisi: ${posisi}. Cabang diminati: ${p.cabang}.${p.pesan ? `\nCatatan pelamar: ${p.pesan.slice(0, 500)}` : ""}

Jawaban:
${k.map((r, i) => `${i + 1}. [${r.bagian === "K" ? "umum" : "posisi"}] ${r.q}\n   Pilihan lain: ${r.opsi.join(" | ")}\n   Dipilih: ${r.jawab ? `${r.jawab} (sifat: ${r.sifat})` : "(tidak dijawab)"}`).join("\n")}`;

export async function analisisPelamar(id: string): Promise<AnalisisAi> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY kosong di .env server");
  const d = await webPelamar<{ pelamar: Pelamar; karakter: Karakter[] | null }>({ query: { id } });
  if (!d.karakter) throw new Error("Pelamar ini belum mengerjakan assessment karakter.");
  const model = "claude-opus-5-5";
  const r = await new Anthropic().messages.create({
    model,
    max_tokens: 8000,
    output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
    messages: [{ role: "user", content: PROMPT(d.pelamar, d.pelamar.judul ?? d.pelamar.posisi, d.karakter) }],
  });
  if (r.stop_reason === "refusal") throw new Error("AI menolak menganalisis");
  if (r.stop_reason === "max_tokens") throw new Error("Jawaban AI terpotong, coba lagi");
  const text = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const ai = JSON.parse(text) as Omit<AnalisisAi, "dibuat" | "model">;
  const hasil: AnalisisAi = { ...ai, skor: ai.skor.map((s) => ({ ...s, nilai: Math.max(0, Math.min(100, Math.round(s.nilai))) })).sort((a, b) => b.nilai - a.nilai), dibuat: new Date().toISOString(), model };
  await webPelamar({ body: { id, ai: hasil } });
  return hasil;
}

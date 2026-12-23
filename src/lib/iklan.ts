// Logika murni dashboard Iklan: sinyal untung/rugi, laba setelah iklan, saran tindakan, saran pembagian anggaran.
export type Kanal = "google" | "meta" | "shopee" | "tokped" | "openai";
export type Sinyal = "up" | "hold" | "watch" | "loss";
export type Margin = Record<Kanal, number>;

export const KANAL: Record<Kanal, { nama: string; warna: string; tempat: string; link: string }> = {
  google: { nama: "Google", warna: "#EAB308", tempat: "Google Ads", link: "https://ads.google.com/aw/campaigns" },
  meta: { nama: "Instagram/Facebook", warna: "#3B82F6", tempat: "Meta Ads Manager", link: "https://adsmanager.facebook.com/adsmanager/manage/campaigns" },
  shopee: { nama: "Shopee", warna: "#F97316", tempat: "Shopee Seller Centre", link: "https://seller.shopee.co.id/portal/marketing/pas/index" },
  tokped: { nama: "Tokopedia/TikTok", warna: "#10B981", tempat: "Seller Center Tokopedia", link: "https://seller-id.tokopedia.com" },
  openai: { nama: "ChatGPT", warna: "#A3A3A3", tempat: "OpenAI Ads Manager", link: "https://ads.openai.com/manage/campaigns" },
};
export const URUT: Kanal[] = ["google", "meta", "shopee", "tokped", "openai"];
export const MARGIN_AWAL: Margin = { google: 0.3, meta: 0.3, shopee: 0.22, tokped: 0.22, openai: 0.3 };
export const SINYAL: Record<Sinyal, string> = { up: "Naikkan", hold: "Pertahankan", watch: "Awasi", loss: "Rugi" };

/** Laba per Rp1 omzet = margin → impas ROAS = 1/margin. Sinyal dari ROAS × margin. Biaya 0 → tanpa sinyal. */
export function sinyal(omzet: number, biaya: number, margin: number): Sinyal | null {
  if (biaya <= 0) return null;
  const q = (omzet / biaya) * margin;
  return q >= 1.5 ? "up" : q >= 1.15 ? "hold" : q >= 0.9 ? "watch" : "loss";
}
export const laba = (omzet: number, biaya: number, margin: number) => omzet * margin - biaya;

export type Kamp = { kanal: Kanal; nama: string; biaya: number; omzet: number; order: number; status?: string };
export type Istilah = { teks: string; kampanye: string; biaya: number; klik: number; konversi: number };
export type Saran = {
  key: string;
  kanal: Kanal;
  sinyal: Sinyal;
  judul: string;
  alasan: string;
  ubah: string;
  dampak: string;
  perluOwner: boolean;
};

const rp = (n: number) => "Rp" + new Intl.NumberFormat("id-ID").format(Math.round(n));
const x = (n: number) => n.toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "×";

/** Saran dari aturan sederhana. Batas biaya dalam rupiah per periode yang dilihat. */
export function saranIklan(kamp: Kamp[], istilah: Istilah[], m: Margin): Saran[] {
  const out: Saran[] = [];
  for (const k of kamp) {
    if (k.status && k.status !== "ENABLED" && k.status !== "ACTIVE") continue; // kampanye dijeda: tidak disarankan
    const s = sinyal(k.omzet, k.biaya, m[k.kanal]);
    const impas = 1 / m[k.kanal];
    const r = k.biaya ? k.omzet / k.biaya : 0;
    if (s === "loss" && k.biaya >= 100_000)
      out.push({
        key: `rugi:${k.kanal}:${k.nama}`,
        kanal: k.kanal,
        sinyal: "loss",
        judul: `Jeda atau kurangi ${k.nama}`,
        alasan: `ROAS ${x(r)} vs impas ${x(impas)}. Rugi ${rp(-laba(k.omzet, k.biaya, m[k.kanal]))} di periode ini.`,
        ubah: "Jeda kampanye, atau turunkan anggaran & persempit target",
        dampak: `hemat ±${rp(k.biaya)} per periode`,
        perluOwner: false,
      });
    else if (s === "up" && k.biaya >= 50_000)
      out.push({
        key: `naik:${k.kanal}:${k.nama}`,
        kanal: k.kanal,
        sinyal: "up",
        judul: `Naikkan anggaran ${k.nama}`,
        alasan: `ROAS ${x(r)}, jauh di atas impas ${x(impas)}. Laba ${rp(laba(k.omzet, k.biaya, m[k.kanal]))}.`,
        ubah: "Naikkan anggaran bertahap, maksimal 30% per hari",
        dampak: "omzet naik kalau anggaran sekarang habis sebelum malam",
        perluOwner: true,
      });
  }
  for (const t of istilah)
    if (t.konversi === 0 && t.biaya >= 150_000)
      out.push({
        key: `neg:google:${t.teks}`,
        kanal: "google",
        sinyal: "watch",
        judul: `Jadikan negatif: "${t.teks}"`,
        alasan: `${rp(t.biaya)} dari ${t.klik} klik tanpa penjualan (${t.kampanye}).`,
        ubah: `Kata kunci negatif: + ${t.teks}`,
        dampak: `hemat ±${rp(t.biaya)} per periode`,
        perluOwner: false,
      });
  const rank: Record<Sinyal, number> = { loss: 0, up: 1, watch: 2, hold: 3 };
  return out.sort((a, b) => rank[a.sinyal] - rank[b.sinyal]);
}

/** Pembagian anggaran disarankan (total sama): 40% biaya kanal Rugi + 15% kanal Awasi dipindah ke kanal dengan laba per rupiah tertinggi. */
export function alokasi(biaya: Partial<Record<Kanal, number>>, omzet: Partial<Record<Kanal, number>>, m: Margin): Record<Kanal, number> {
  const now = Object.fromEntries(URUT.map((k) => [k, biaya[k] ?? 0])) as Record<Kanal, number>;
  const rec = { ...now };
  const aktif = URUT.filter((k) => now[k] > 0);
  const best = [...aktif].sort((a, b) => laba(omzet[b] ?? 0, now[b], m[b]) / now[b] - laba(omzet[a] ?? 0, now[a], m[a]) / now[a])[0];
  if (!best || sinyal(omzet[best] ?? 0, now[best], m[best]) === "loss") return rec;
  for (const k of aktif) {
    const s = sinyal(omzet[k] ?? 0, now[k], m[k]);
    const geser = k === best ? 0 : s === "loss" ? now[k] * 0.4 : s === "watch" ? now[k] * 0.15 : 0;
    rec[k] -= geser;
    rec[best] += geser;
  }
  return rec;
}

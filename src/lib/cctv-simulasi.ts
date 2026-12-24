// Simulasi Kinerja CCTV: data contoh deterministik (seed = toko + tanggal), belum tersambung kamera.
export const TOKO = ["Jogja", "Solo", "Semarang"] as const;
export type Toko = (typeof TOKO)[number];
export const JAM = Array.from({ length: 12 }, (_, i) => 10 + i); // 10.00–21.00

function acak(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
}

export type Staf = { nama: string; diLantai: number; dilayani: number; sapa: number; kasirKosong: number };
export type Kejadian = { jam: string; jenis: "tunggu" | "kasir" | "ramai"; teks: string };

export function simulasi(toko: Toko, tanggal: string) {
  const r = acak(`${toko}|${tanggal}`);
  const puncak = toko === "Jogja" ? 1.4 : 1;
  const perJam = JAM.map((j) => {
    const ramai = j >= 16 && j <= 19 ? 2 : j >= 12 && j <= 14 ? 1.3 : 0.8;
    return { jam: j, pengunjung: Math.round((4 + r() * 6) * ramai * puncak), staf: Math.max(1, Math.round(2 + r() * 1.6 - (j >= 16 && j <= 19 && r() > 0.6 ? 1 : 0))) };
  });
  const staf: Staf[] = ["Staf A", "Staf B", "Staf C"].map((nama) => ({
    nama,
    diLantai: Math.round((5 + r() * 3) * 10) / 10,
    dilayani: Math.round(15 + r() * 30),
    sapa: Math.round(8 + r() * 50),
    kasirKosong: Math.round(r() * 25),
  }));
  const kejadian: Kejadian[] = [];
  for (const p of perJam) {
    if (p.pengunjung / p.staf > 6) kejadian.push({ jam: `${p.jam}.${String(Math.floor(r() * 60)).padStart(2, "0")}`, jenis: "ramai", teks: `${p.pengunjung} pengunjung, hanya ${p.staf} staf di lantai` });
    if (r() > 0.75) kejadian.push({ jam: `${p.jam}.${String(Math.floor(r() * 60)).padStart(2, "0")}`, jenis: "tunggu", teks: `Pelanggan menunggu ${1 + Math.floor(r() * 3)} menit ${Math.floor(r() * 60)} detik sebelum disapa` });
    if (r() > 0.85) kejadian.push({ jam: `${p.jam}.${String(Math.floor(r() * 60)).padStart(2, "0")}`, jenis: "kasir", teks: `Kasir kosong ${3 + Math.floor(r() * 8)} menit saat ada pelanggan` });
  }
  const pengunjung = perJam.reduce((s, p) => s + p.pengunjung, 0);
  const sapa = Math.round(staf.reduce((s, x) => s + x.sapa * x.dilayani, 0) / staf.reduce((s, x) => s + x.dilayani, 0));
  const kasirDijaga = Math.round(100 - staf.reduce((s, x) => s + x.kasirKosong, 0) / 6);
  return { perJam, staf, kejadian, pengunjung, sapa, kasirDijaga };
}

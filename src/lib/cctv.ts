// CCTV uji Jogja: status robot + ringkasan per jam dari data per menit.
export type StatusCctv = { at: string; login: boolean; pesan: string | null; kamera: string[] };

/** Kunci S3 gambar terakhir per kamera (atau "login" = layar login Bardi). Ditimpa tiap menit. */
export const kunciFoto = (kamera: string) => `cctv/${kamera.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.jpg`;

/** Kamera depan (pintu/parkir) tidak dihitung sebagai "orang di dalam toko". */
export const kameraDepan = (k: string) => /depan/i.test(k);

/** Data per menit → per jam WIB: rata-rata orang di toko (jumlah rata kamera dalam) & per kamera. */
export function perJam(rows: { kamera: string; at: Date; maks: number; rata: number }[]) {
  const jam = new Map<number, { menit: Map<number, number>; depan: Map<number, number> }>();
  for (const r of rows) {
    const j = new Date(r.at.getTime() + 7 * 3600_000).getUTCHours();
    const m = r.at.getTime();
    const g = jam.get(j) ?? jam.set(j, { menit: new Map(), depan: new Map() }).get(j)!;
    const t = kameraDepan(r.kamera) ? g.depan : g.menit;
    t.set(m, (t.get(m) ?? 0) + r.rata);
  }
  const avg = (m: Map<number, number>) => (m.size ? [...m.values()].reduce((a, b) => a + b, 0) / m.size : 0);
  return [...jam.entries()].sort((a, b) => a[0] - b[0]).map(([j, g]) => ({ jam: j, dalam: avg(g.menit), depan: avg(g.depan) }));
}

/** Cabang dari nama kamera Bardi: "TRT JOG - …" → Jogja, SOC → Solo, SMG → Semarang. */
export const cabangKamera = (k: string) => (/\bJOG\b/i.test(k) ? "Jogja" : /\bSOC\b/i.test(k) ? "Solo" : /\bSMG\b/i.test(k) ? "Semarang" : "Lain");

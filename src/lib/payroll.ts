// Hitung gaji (payroll) — fungsi murni, dipakai server action & tes.
// Tarif BPJS 2026: Kesehatan 4% perusahaan + 1% karyawan (batas upah 12 jt);
// TK: JHT 3,7% + 2%, JP 2% + 1% (batas upah, diatur di Aturan), JKK (risiko, %) & JKM 0,3% perusahaan.
// PPh 21 bulanan metode TER (PP 58/2023). ponytail: masa Desember (hitung ulang tahunan Pasal 17) & gross-up belum; tambah saat ada karyawan kena pajak.

export type Tunjangan = { nama: string; nominal: number; perHari?: boolean };
export type Profil = { gajiPokok: number; tunjangan: Tunjangan[]; ptkp: string; bpjsKes: boolean; bpjsTk: boolean };
/** Aturan per cabang: dasar upah lembur (upah/jam = upah ÷ 173). telat30/telat60 lama (tarif telat) tak dipakai sejak Revisi 2. */
export type AturanCabang = { upahTetap: number; upahKontrak: number; telat30?: number; telat60?: number };
export type Aturan = {
  cabang?: Record<string, AturanCabang>; // branchId → aturan; tanpa entri = pakai potong/lembur global di bawah
  mulaiTanggal: number; // awal periode (1 = bulan kalender; 26 = 26 bln lalu s/d 25)
  hariKerja: number; // pembagi gaji harian (potong alpa/izin)
  potongAlpa: boolean; // pegawai tidak tetap: alpa & izin memotong gaji pokok (tetap tidak pernah dipotong)
  potongTelatPerMenit: number;
  lemburPerJam: number;
  pph21: "potong" | "tanggung" | "tidak";
  jkkPersen: number;
  batasBpjsKes: number;
  batasJp: number;
};
export const ATURAN_AWAL: Aturan = {
  mulaiTanggal: 1,
  hariKerja: 26,
  potongAlpa: true,
  potongTelatPerMenit: 0,
  lemburPerJam: 0,
  pph21: "potong",
  jkkPersen: 0.24,
  batasBpjsKes: 12_000_000,
  batasJp: 10_547_400,
};

export type Baris = { nama: string; nominal: number };
/** Input slip yang bisa diubah HR (absen dari Hub, sisanya manual). */
export type Input = {
  hadir: number; alpa: number; telatMenit: number; lemburJam: number;
  telatHarian?: number[]; // menit telat per hari
  menitJadwal?: number; // total menit kerja terjadwal periode (roster, tanpa libur) → pembagi potongan telat
  izin?: number; // hari izin
  lemburHari?: number[]; // jam lembur per hari (jam ke-1 ×1,5, berikutnya ×2)
  cabangId?: string | null;
  tetap?: boolean; // masa kerja ≥ 12 bulan
  kpiVideo?: number[]; // nilai KPI per video dari Tim Media
  manual: Baris[];
  kasbon: { id: string; nominal: number }[];
};
export type Hasil = { pendapatan: Baris[]; potongan: Baris[]; perusahaan: Baris[]; bruto: number; totalPotongan: number; neto: number };

export const PTKP = ["TK/0", "TK/1", "TK/2", "TK/3", "K/0", "K/1", "K/2", "K/3"] as const;
const KATEGORI: Record<string, "A" | "B" | "C"> = { "TK/0": "A", "TK/1": "A", "K/0": "A", "TK/2": "B", "TK/3": "B", "K/1": "B", "K/2": "B", "K/3": "C" };

// Tabel TER bulanan: [batas atas bruto (ribu rupiah), tarif %]. Di atas baris terakhir = 34%.
const TER: Record<"A" | "B" | "C", [number, number][]> = {
  A: [[5400, 0], [5650, 0.25], [5950, 0.5], [6300, 0.75], [6750, 1], [7500, 1.25], [8550, 1.5], [9650, 1.75], [10050, 2], [10350, 2.25], [10700, 2.5], [11050, 3], [11600, 3.5], [12500, 4], [13750, 5], [15100, 6], [16950, 7], [19750, 8], [24150, 9], [26450, 10], [28000, 11], [30050, 12], [32400, 13], [35400, 14], [39100, 15], [43850, 16], [47800, 17], [51400, 18], [56300, 19], [62200, 20], [68600, 21], [77500, 22], [89000, 23], [103000, 24], [125000, 25], [157000, 26], [206000, 27], [337000, 28], [454000, 29], [550000, 30], [695000, 31], [910000, 32], [1400000, 33]],
  B: [[6200, 0], [6500, 0.25], [6850, 0.5], [7300, 0.75], [9200, 1], [10750, 1.5], [11250, 2], [11600, 2.5], [12600, 3], [13600, 4], [14950, 5], [16400, 6], [18450, 7], [21850, 8], [26000, 9], [27700, 10], [29350, 11], [31450, 12], [33950, 13], [37100, 14], [41100, 15], [45800, 16], [49500, 17], [53800, 18], [58500, 19], [64000, 20], [71000, 21], [80000, 22], [93000, 23], [109000, 24], [129000, 25], [163000, 26], [211000, 27], [374000, 28], [459000, 29], [555000, 30], [704000, 31], [957000, 32], [1405000, 33]],
  C: [[6600, 0], [6950, 0.25], [7350, 0.5], [7800, 0.75], [8850, 1], [9800, 1.25], [10950, 1.5], [11200, 1.75], [12050, 2], [12950, 3], [14150, 4], [15550, 5], [17050, 6], [19500, 7], [22700, 8], [26600, 9], [28100, 10], [30100, 11], [32600, 12], [35400, 13], [38900, 14], [43000, 15], [47400, 16], [51200, 17], [55800, 18], [60400, 19], [66700, 20], [74500, 21], [83200, 22], [95600, 23], [110000, 24], [134000, 25], [169000, 26], [221000, 27], [390000, 28], [463000, 29], [561000, 30], [709000, 31], [965000, 32], [1419000, 33]],
};

/** Tarif TER (%) untuk bruto sebulan. */
export function tarifTer(ptkp: string, bruto: number): number {
  const t = TER[KATEGORI[ptkp] ?? "A"];
  return t.find(([batas]) => bruto <= batas * 1000)?.[1] ?? 34;
}

const persen = (x: number, p: number) => Math.round((x * p) / 100);
const isi = (b: Baris[]) => b.filter((x) => x.nominal);
const jumlah = (b: Baris[]) => b.reduce((t, x) => t + x.nominal, 0);

/** Upah tetap bulanan (dasar BPJS & THR): gaji pokok + tunjangan tetap (bukan per hari). */
export const upahTetap = (p: Profil) => p.gajiPokok + p.tunjangan.filter((t) => !t.perHari).reduce((s, t) => s + t.nominal, 0);

/** Pajak + susun hasil dari pendapatan kena pajak, potongan, dan beban perusahaan. */
function susun(p: Profil, a: Aturan, pendapatan: Baris[], potongan: Baris[], perusahaan: Baris[]): Hasil {
  const brutoPajak = jumlah(pendapatan) + jumlah(perusahaan.filter((x) => /JKK|JKM|BPJS Kesehatan/.test(x.nama)));
  const pph = a.pph21 === "tidak" ? 0 : persen(Math.max(0, brutoPajak), tarifTer(p.ptkp, brutoPajak));
  if (pph) (a.pph21 === "potong" ? potongan : perusahaan).push({ nama: `PPh 21 (TER ${tarifTer(p.ptkp, brutoPajak)}%)`, nominal: pph });
  const bruto = jumlah(isi(pendapatan));
  const totalPotongan = jumlah(isi(potongan));
  return { pendapatan: isi(pendapatan), potongan: isi(potongan), perusahaan: isi(perusahaan), bruto, totalPotongan, neto: bruto - totalPotongan };
}

export const upahJam = (c: AturanCabang, tetap: boolean) => (tetap ? c.upahTetap : c.upahKontrak) / 173;

/** Potongan telat shift (Revisi 2 Finance 21 Des 2026): gaji pokok ÷ total menit kerja terjadwal × total menit telat, dibulatkan sekali. */
export const potongTelat = (gajiPokok: number, menitJadwal: number, menitTelat: number) =>
  menitJadwal > 0 && menitTelat > 0 ? Math.round((gajiPokok / menitJadwal) * menitTelat) : 0;

/** Upah lembur 1 hari: jam pertama ×1,5, jam berikutnya ×2 (Kepmenaker 102/2004). */
export const upahLembur = (jam: number, perJam: number) => (Math.min(jam, 1) * 1.5 + Math.max(jam - 1, 0) * 2) * perJam;

/** Bonus 1 video dari nilai KPI (brief Finance 18 Des 2026). */
export const bonusVideo = (kpi: number) => (kpi >= 90 ? 30_000 : kpi >= 80 ? 20_000 : kpi >= 70 ? 10_000 : 5_000);

/** Slip gaji bulanan. */
export function hitungGaji(p: Profil, a: Aturan, i: Input): Hasil {
  const pendapatan: Baris[] = [{ nama: "Gaji pokok", nominal: p.gajiPokok }];
  for (const t of p.tunjangan) pendapatan.push({ nama: t.perHari ? `${t.nama} (${i.hadir} hari)` : t.nama, nominal: t.perHari ? t.nominal * i.hadir : t.nominal });
  const c = i.cabangId ? a.cabang?.[i.cabangId] : undefined;
  const jamCabang = c ? upahJam(c, i.tetap ?? true) : 0;
  const lembur = (i.lemburHari ?? []).filter((h) => h > 0);
  if (c && lembur.length) {
    const jam = lembur.reduce((s, h) => s + h, 0);
    pendapatan.push({ nama: `Lembur ${lembur.length} hari (${jam.toLocaleString("id-ID")} jam)`, nominal: Math.round(lembur.reduce((s, h) => s + upahLembur(h, jamCabang), 0)) });
  } else if (i.lemburJam) pendapatan.push({ nama: `Lembur ${i.lemburJam} jam`, nominal: Math.round(i.lemburJam * a.lemburPerJam) });
  const kpi = (i.kpiVideo ?? []).filter((k) => k > 0);
  if (kpi.length) pendapatan.push({ nama: `Bonus video (${kpi.length} video)`, nominal: kpi.reduce((s, k) => s + bonusVideo(k), 0) });
  for (const m of i.manual) if (m.nominal > 0) pendapatan.push(m);

  const potongan: Baris[] = [];
  // Pegawai tetap: gaji pokok utuh walau cuti/izin. Tidak tetap: gaji dari hari masuk (alpa & izin memotong).
  const bolos = (i.alpa ?? 0) + (i.izin ?? 0);
  if (a.potongAlpa && i.tetap === false && bolos) potongan.push({ nama: [i.alpa && `Alpa ${i.alpa}`, i.izin && `Izin ${i.izin}`].filter(Boolean).join(" · ") + " hari", nominal: bolos * Math.round(p.gajiPokok / a.hariKerja) });
  const telat = (i.telatHarian ?? []).filter((m) => m > 0);
  if (i.menitJadwal && i.telatMenit) potongan.push({ nama: `Telat ${telat.length || ""} kali (${i.telatMenit} menit)`.replace("  ", " "), nominal: potongTelat(p.gajiPokok, i.menitJadwal, i.telatMenit) });
  else if (a.potongTelatPerMenit && i.telatMenit) potongan.push({ nama: `Telat ${i.telatMenit} menit`, nominal: i.telatMenit * a.potongTelatPerMenit });
  for (const m of i.manual) if (m.nominal < 0) potongan.push({ nama: m.nama, nominal: -m.nominal });
  for (const k of i.kasbon) potongan.push({ nama: "Cicilan kasbon", nominal: k.nominal });

  const dasar = upahTetap(p);
  const kes = Math.min(dasar, a.batasBpjsKes);
  const jp = Math.min(dasar, a.batasJp);
  const perusahaan: Baris[] = [];
  if (p.bpjsKes) {
    potongan.push({ nama: "BPJS Kesehatan 1%", nominal: persen(kes, 1) });
    perusahaan.push({ nama: "BPJS Kesehatan 4%", nominal: persen(kes, 4) });
  }
  if (p.bpjsTk) {
    potongan.push({ nama: "BPJS JHT 2%", nominal: persen(dasar, 2) }, { nama: "BPJS JP 1%", nominal: persen(jp, 1) });
    perusahaan.push(
      { nama: "BPJS JHT 3,7%", nominal: persen(dasar, 3.7) },
      { nama: "BPJS JP 2%", nominal: persen(jp, 2) },
      { nama: `BPJS JKK ${a.jkkPersen}%`, nominal: persen(dasar, a.jkkPersen) },
      { nama: "BPJS JKM 0,3%", nominal: persen(dasar, 0.3) },
    );
  }
  return susun(p, a, pendapatan, potongan, perusahaan);
}

/** Bulan masa kerja penuh dari tanggal masuk sampai `pada`. */
export function masaKerjaBulan(masuk: Date, pada: Date): number {
  const b = (pada.getUTCFullYear() - masuk.getUTCFullYear()) * 12 + pada.getUTCMonth() - masuk.getUTCMonth();
  return pada.getUTCDate() < masuk.getUTCDate() ? b - 1 : b;
}

/** THR keagamaan: ≥12 bulan = 1× upah tetap; 1–11 bulan = proporsional; <1 bulan = 0. Tanggal masuk kosong = dianggap ≥12 bulan. */
export function hitungThr(p: Profil, a: Aturan, bulanKerja: number | null, manual: Baris[] = []): Hasil {
  const upah = upahTetap(p);
  const nilai = bulanKerja == null || bulanKerja >= 12 ? upah : bulanKerja < 1 ? 0 : Math.round((upah * bulanKerja) / 12);
  const pendapatan: Baris[] = [{ nama: bulanKerja != null && bulanKerja < 12 ? `THR (${bulanKerja}/12 bulan)` : "THR", nominal: nilai }];
  for (const m of manual) if (m.nominal > 0) pendapatan.push(m);
  const potongan = manual.filter((m) => m.nominal < 0).map((m) => ({ nama: m.nama, nominal: -m.nominal }));
  return susun(p, a, pendapatan, potongan, []);
}

/** Periode "YYYY-MM" → [mulai, sampai] (tanggal UTC = kunci hari WIB). */
export function rentangPeriode(bulan: string, mulaiTanggal: number): [Date, Date] {
  const [y, m] = bulan.split("-").map(Number);
  if (mulaiTanggal <= 1) return [new Date(Date.UTC(y, m - 1, 1)), new Date(Date.UTC(y, m, 0))];
  return [new Date(Date.UTC(y, m - 2, mulaiTanggal)), new Date(Date.UTC(y, m - 1, mulaiTanggal - 1))];
}

export const rupiah = (n: number) => "Rp " + n.toLocaleString("id-ID");
export const STATUS_LABEL: Record<string, string> = { DRAFT: "Draft", FINAL: "Final", DIBAYAR: "Dibayar" };

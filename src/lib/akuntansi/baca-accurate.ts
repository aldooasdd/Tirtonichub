// Baca file ekspor Accurate Online (.xlsx). Laporan Accurate pakai sel gabungan dan posisi kolom
// bisa geser tiap halaman, jadi header dicari ulang setiap ketemu baris judul kolom.
export type Sel = string | number | null;
export type Baris = Sel[];

const teks = (v: Sel) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());
const angka = (v: Sel) => (typeof v === "number" ? v : Number(String(v ?? "").replace(/,/g, "")) || 0);

/** Tanggal "dd/mm/yyyy" atau "yyyy-mm-dd" → Date UTC 00:00. */
export function tgl(v: Sel): Date | null {
  const s = teks(v);
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (m) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  return null;
}

const BULAN: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6, agt: 7, agu: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, des: 11, dec: 11 };
/** "10 Des 2026" → Date. */
export function tglTeks(s: string): Date | null {
  const m = s.match(/(\d{1,2}) (\w{3})\w* (\d{4})/);
  return m && m[2].toLowerCase() in BULAN ? new Date(Date.UTC(+m[3], BULAN[m[2].toLowerCase()], +m[1])) : null;
}

export type Jenis = "akun" | "neraca" | "pemasok" | "aset" | "utang" | "piutang" | "persediaan";

/** Kenali jenis file dari judul / header. */
export function kenali(rows: Baris[]): Jenis | null {
  const atas = rows.slice(0, 12).flat().map(teks);
  if (atas.includes("Kode Perkiraan")) return "akun";
  if (atas.includes("ID Pemasok")) return "pemasok";
  if (atas.includes("Kode Aset")) return "aset";
  if (atas.includes("Neraca Percobaan")) return "neraca";
  if (atas.includes("Nilai Persediaan")) return "persediaan";
  if (atas.includes("Faktur Belum Lunas")) return rows.flat().map(teks).includes("Piutang") ? "piutang" : "utang";
  return null;
}

/** Tabel biasa (baris 1 = header): daftar akun, pemasok, aset. */
export function tabel(rows: Baris[]): Record<string, Sel>[] {
  const head = (rows[0] ?? []).map(teks);
  return rows.slice(1).filter((r) => r.some((v) => teks(v))).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? null])));
}

export type AkunRow = { kode: string; nama: string; tipe: string; induk: string | null; mataUang: string };
export function bacaAkun(rows: Baris[]): AkunRow[] {
  return tabel(rows)
    .map((r) => ({ kode: teks(r["Kode Perkiraan"]), nama: teks(r["Nama"]), tipe: teks(r["Tipe Akun"]), induk: teks(r["Akun Induk"]) || null, mataUang: teks(r["Mata Uang"]) || "IDR" }))
    .filter((a) => a.kode && a.nama);
}

export type PemasokRow = { kode: string; nama: string; mataUang: string; termin: string | null; npwp: string | null };
export function bacaPemasok(rows: Baris[]): PemasokRow[] {
  return tabel(rows)
    .map((r) => ({ kode: teks(r["ID Pemasok"]), nama: teks(r["Nama"]), mataUang: teks(r["Mata Uang Utama"]) || "IDR", termin: teks(r["Syarat Pembayaran"]) || null, npwp: teks(r["NPWP"]) || null }))
    .filter((p) => p.kode && p.nama);
}

export type AsetRow = { kode: string; nama: string; kategori: string | null; tglPakai: Date; harga: number; nilaiSisa: number; umurBulan: number; qty: number; akunAset: string | null; akunAkum: string | null; akunBeban: string | null; cabang: string | null };
export function bacaAset(rows: Baris[]): AsetRow[] {
  return tabel(rows)
    .map((r) => ({
      kode: teks(r["Kode Aset"]),
      nama: teks(r["Nama"]),
      kategori: teks(r["Kategori Aset"]) || null,
      tglPakai: tgl(r["Tanggal Pakai"]) ?? tgl(r["Tanggal Beli"]) ?? new Date(0),
      harga: angka(r["Jumlah"]),
      nilaiSisa: angka(r["Nilai Sisa"]),
      umurBulan: angka(r["Umur Aset Tahun"]) * 12 + angka(r["Umur Aset Bulan"]),
      qty: angka(r["Kuantitas"]) || 1,
      akunAset: teks(r["Akun Aset"]) || null,
      akunAkum: teks(r["Akun Akumulasi Penyusutan"]) || null,
      akunBeban: teks(r["Akun Beban Penyusutan"]) || null,
      cabang: teks(r["Cabang"]) || null,
    }))
    .filter((a) => a.kode && a.nama);
}

/** Cari kolom pertama berisi teks header `h` di baris. */
const kolom = (r: Baris, h: string) => r.findIndex((v) => teks(v) === h);

export type SaldoRow = { kode: string; nama: string; saldo: number };
/** Neraca percobaan: saldo akhir per akun (debit − kredit). Akun induk (punya anak) dilewati. */
export function bacaNeraca(rows: Baris[]): { per: Date | null; saldo: SaldoRow[] } {
  let per: Date | null = null;
  let c: { kode: number; nama: number; d: number; k: number } | null = null;
  const out: (SaldoRow & { induk: boolean })[] = [];
  for (const r of rows) {
    const t = r.map(teks);
    const judul = t.find((x) => /s\/d/.test(x));
    if (judul && !per) per = tglTeks(judul.split("s/d")[1]);
    if (t.includes("Kode") && t.some((x) => x.startsWith("Saldo Akhir"))) {
      c = { kode: kolom(r, "Kode"), nama: kolom(r, "Nama"), d: t.findIndex((x) => x.startsWith("Saldo Akhir (Debit")), k: t.findIndex((x) => x.startsWith("Saldo Akhir (Kredit")) };
      continue;
    }
    if (!c) continue;
    const mentah = r[c.kode] == null ? "" : String(r[c.kode]);
    const kode = mentah.trim();
    if (!/^\d+$/.test(kode)) continue;
    out.push({ kode, nama: teks(r[c.nama]), saldo: angka(r[c.d]) - angka(r[c.k]), induk: !/^\s/.test(mentah) });
  }
  // Baris tanpa indentasi = akun induk (jumlah anak) kecuali tak punya anak sama sekali.
  const punyaAnak = (i: number) => out[i].induk && out[i + 1] && !out[i + 1].induk;
  return { per, saldo: out.filter((_, i) => !punyaAnak(i)).map(({ kode, nama, saldo }) => ({ kode, nama, saldo })) };
}

export type FakturRow = { pihak: string; no: string; tanggal: Date; jatuhTempo: Date | null; total: number; sisa: number };
/** Faktur belum lunas (utang/piutang): nama pihak di baris grup, lalu baris faktur. */
export function bacaFaktur(rows: Baris[], jenis: "utang" | "piutang"): FakturRow[] {
  const kunci = jenis === "utang" ? "Utang" : "Piutang";
  let c: { no: number; tgl: number; jt: number; total: number; sisa: number } | null = null;
  let pihak = "";
  const out: FakturRow[] = [];
  for (const r of rows) {
    const t = r.map(teks);
    if (t.includes("Nomor #") && t.includes(kunci)) {
      c = { no: kolom(r, "Nomor #"), tgl: kolom(r, "Tanggal"), jt: kolom(r, "Jatuh Tempo"), total: kolom(r, "Total"), sisa: kolom(r, kunci) };
      continue;
    }
    const no = c ? t[c.no] : "";
    const tanggal = c ? tgl(r[c.tgl]) : null;
    if (c && no && tanggal) {
      out.push({ pihak, no, tanggal, jatuhTempo: tgl(r[c.jt]), total: angka(r[c.total]), sisa: angka(r[c.sisa]) });
      continue;
    }
    // Baris grup: teks nama pihak berulang di beberapa sel, tanpa nomor faktur.
    const nama = t.find((x) => x && x !== "Indonesian Rupiah" && !/^(Sisa Kredit|:|Total|Nomor #)$/.test(x) && !/^-?\d/.test(x));
    if (nama && !t.some((x) => /^Tercetak|^Halaman|^ACCURATE|^Faktur Belum|^Per Tgl|^Cabang|Tirtonic Tennis Store/.test(x))) pihak = nama;
  }
  return out;
}

export type StokRow = { kode: string; nama: string; qty: number; nilai: number; hpp: number | null };
/** Nilai Persediaan: saldo akhir per kode barang + HPP/unit (saldo akhir, lalu keluar, masuk, saldo awal: yang pertama ada). */
export function bacaPersediaan(rows: Baris[]): { per: Date | null; stok: StokRow[] } {
  let per: Date | null = null;
  let c: { kode: number; nama: number; pasang: [number, number][] } | null = null;
  const out: StokRow[] = [];
  for (const r of rows) {
    const t = r.map(teks);
    const judul = t.find((x) => /s\/d/.test(x));
    if (judul && !per) per = tglTeks(judul.split("s/d")[1]);
    if (t.includes("Kode Barang") && t.includes("Kuantitas")) {
      const pasang = t.flatMap((x, i) => (x === "Kuantitas" ? [[i, t.indexOf("Nilai", i)] as [number, number]] : []));
      c = { kode: kolom(r, "Kode Barang"), nama: kolom(r, "Nama Barang"), pasang };
      continue;
    }
    if (!c) continue;
    const kode = t[c.kode];
    if (!kode || kode === "Kode Barang" || /^Total/.test(t[c.nama] ?? "")) continue;
    // Kolom dari kanan: saldo akhir, keluar, masuk, saldo awal (jumlah pasangan bisa kurang).
    const [akhir, keluar, masuk, awal] = c.pasang.map(([q, v]) => ({ q: angka(r[q]), v: angka(r[v]) })).reverse();
    const hppDari = [akhir, keluar, masuk, awal].find((x) => x && x.q > 0 && x.v > 0);
    out.push({ kode, nama: t[c.nama], qty: akhir?.q ?? 0, nilai: akhir?.v ?? 0, hpp: hppDari ? Math.round((hppDari.v / hppDari.q) * 100) / 100 : null });
  }
  return { per, stok: out };
}

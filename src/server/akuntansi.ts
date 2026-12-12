// Akuntansi uji coba (pengganti Accurate): saldo, jurnal, peta akun. Aturan murni di src/lib/akuntansi/aturan.ts.
import { Prisma } from "@/generated/prisma";
import { prisma } from "@/server/db";
import { AKUN_METODE } from "@/lib/rekening";
import { rapikan, selisih, r2, type AkunSaldo, type Draft, type Peta } from "@/lib/akuntansi/aturan";

export const n = (d: Prisma.Decimal | number | null | undefined) => (d == null ? 0 : Number(d));

/** "YYYY-MM-DD" (WIB) → awal / akhir hari. */
export const awalHari = (d: string) => new Date(`${d}T00:00:00+07:00`);
export const akhirHari = (d: string) => new Date(`${d}T23:59:59.999+07:00`);
export const hariIni = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
export const tglWib = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
export const isTgl = (s: string | undefined | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

export async function getSetting(key: string) {
  return (await prisma.akSetting.findUnique({ where: { key } }))?.value ?? null;
}
export async function setSetting(key: string, value: string) {
  await prisma.akSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

/** Tanggal saldo awal (dari neraca percobaan Accurate). Jurnal Hub mulai sehari sesudahnya. */
export async function cutoff(): Promise<string | null> {
  return getSetting("cutoff");
}
export async function mulaiBuku(): Promise<Date | null> {
  const c = await cutoff();
  return c ? new Date(akhirHari(c).getTime() + 1) : null;
}

// ---- Peta akun ----
/** Tebakan awal dari daftar akun Accurate Tirtonic; Finance bisa ganti di Jurnal Otomatis. */
const BAWAAN: Record<string, string> = {
  penjualan: "400001", diskon: "400004", piutang: "110310", hpp: "5101", persediaan: "110401",
  "persediaan:Raket": "110410", "persediaan:Sepatu": "110411", "persediaan:Apparel": "110412", "persediaan:Aksesoris": "110414", "persediaan:Senar": "110416",
  belumtagih: "210203", utang: "210101", ppnmasukan: "110504", ppnkeluaran: "210201",
  "mp:SHOPEE": "110134", "mp:TOKOPEDIA": "110135", "mpfee:SHOPEE": "600032", "mpfee:TOKOPEDIA": "600033", mpadj: "710005",
  "persediaan:Tas": "110413", "persediaan:Bola": "110415",
  "penjualan:Jasa": "400002", "mp:WEBSITE": "110142",
  returjual: "400003", returbeli: "210203", selisihstok: "600027", uangmuka: "210102", refund: "600034", cashback: "600036", adminbank: "720002",
  "beban:lain": "600020", "aset:akum": "12000604", "aset:beban": "600024", modal: "300001",
};
export const PETA_TETAP = Object.keys(BAWAAN).filter((k) => !k.startsWith("aset:") && k !== "modal");

export async function petaSemua(): Promise<Map<string, string>> {
  const [rows, akun, cabang] = await Promise.all([
    prisma.akSetting.findMany({ where: { key: { startsWith: "peta:" } } }),
    prisma.akAkun.findMany({ select: { kode: true, nama: true } }),
    prisma.branch.findMany({ select: { name: true } }),
  ]);
  const ada = new Set(akun.map((a) => a.kode));
  const m = new Map<string, string>();
  for (const [k, v] of Object.entries(BAWAAN)) if (ada.has(v)) m.set(k, v);
  // Kas kasir per cabang: akun bernama "Kas Kasir <kota>".
  for (const b of cabang) {
    const kota = b.name.replace(/^Tirtonic\s+(Cabang\s+)?/i, "").trim();
    const kas = akun.find((a) => a.nama.toLowerCase() === `kas kasir ${kota}`.toLowerCase());
    if (kas) m.set(`bayar:Tunai:${kota}`, kas.kode);
  }
  // Metode bayar → rekening (tabel Finance di lib/rekening), dicocokkan dengan nama akun.
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const [metode, nama] of Object.entries(AKUN_METODE)) {
    const a = akun.find((x) => norm(x.nama) === norm(nama));
    if (a) m.set(`bayar:${metode}`, a.kode);
  }
  for (const r of rows) {
    const k = r.key.slice(5);
    if (r.value) m.set(k, r.value);
    else m.delete(k);
  }
  return m;
}
export const jadiPeta = (m: Map<string, string>): Peta => (k) => m.get(k) ?? null;

// ---- Jurnal ----
async function nomor(tx: Prisma.TransactionClient, tanggal: Date) {
  const pre = `JU-${tglWib(tanggal).slice(2).replace(/-/g, "")}-`;
  const c = await tx.akJurnal.count({ where: { no: { startsWith: pre } } });
  return pre + String(c + 1).padStart(3, "0");
}

export type Simpan = Draft & { sumber: string; refId?: string | null; userId?: string | null };

/** Simpan jurnal. Jurnal otomatis (sumber+refId) diganti bila sudah ada, nomor tetap. */
export async function simpanJurnal(j: Simpan): Promise<string> {
  const baris = rapikan(j.baris);
  if (baris.length < 2) throw new Error("Jurnal minimal 2 baris.");
  if (selisih(baris)) throw new Error(`Debit dan kredit tidak seimbang (selisih ${selisih(baris).toLocaleString("id-ID")}).`);
  const mulai = await mulaiBuku();
  if (!mulai) throw new Error("Impor neraca percobaan Accurate dulu (tanggal saldo awal belum ada).");
  if (j.tanggal < mulai) throw new Error(`Tanggal jurnal harus sesudah tanggal saldo awal (${tglWib(new Date(mulai.getTime() - 1))}).`);
  const kode = [...new Set(baris.map((b) => b.akun))];
  const ada = await prisma.akAkun.count({ where: { kode: { in: kode } } });
  if (ada !== kode.length) throw new Error("Ada akun yang tidak terdaftar.");
  for (let coba = 0; ; coba++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const lama = j.refId ? await tx.akJurnal.findUnique({ where: { sumber_refId: { sumber: j.sumber, refId: j.refId } }, select: { id: true, no: true } }) : null;
        if (lama) await tx.akJurnal.delete({ where: { id: lama.id } });
        const r = await tx.akJurnal.create({
          data: {
            no: lama?.no ?? (await nomor(tx, j.tanggal)),
            tanggal: j.tanggal,
            ket: j.ket.slice(0, 300),
            sumber: j.sumber,
            refId: j.refId ?? null,
            cabang: j.cabang ?? null,
            userId: j.userId ?? null,
            baris: { create: baris.map((b) => ({ akun: b.akun, debit: r2(b.debit), kredit: r2(b.kredit), ket: b.ket?.slice(0, 200) || null })) },
          },
        });
        return r.id;
      });
    } catch (e) {
      // nomor kembar (dua simpan bersamaan) → coba lagi
      if (coba < 3 && e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
      throw e;
    }
  }
}

// ---- Saldo ----
type Mutasi = Map<string, number>;
async function mutasi(dari: Date | null, sampai: Date | null): Promise<Mutasi> {
  const g = await prisma.akJurnalBaris.groupBy({
    by: ["akun"],
    where: { jurnal: { tanggal: { ...(dari ? { gte: dari } : {}), ...(sampai ? { lte: sampai } : {}) } } },
    _sum: { debit: true, kredit: true },
  });
  return new Map(g.map((x) => [x.akun, r2(n(x._sum.debit) - n(x._sum.kredit))]));
}

/** Saldo semua akun per akhir tanggal `per` (saldo awal Accurate + jurnal Hub). */
export async function saldoPer(per: string): Promise<(AkunSaldo & { induk: string | null; saldoAwal: number; aktif: boolean })[]> {
  const [akun, mulai] = await Promise.all([prisma.akAkun.findMany({ orderBy: { kode: "asc" } }), mulaiBuku()]);
  const m = await mutasi(mulai, akhirHari(per));
  return akun.map((a) => ({ kode: a.kode, nama: a.nama, tipe: a.tipe, induk: a.induk, aktif: a.aktif, saldoAwal: n(a.saldoAwal), saldo: r2(n(a.saldoAwal) + (m.get(a.kode) ?? 0)) }));
}

/** Mutasi akun dalam periode (untuk laba rugi). Periode sebelum tanggal saldo awal tidak tercatat di Hub. */
export async function mutasiPeriode(dari: string, sampai: string): Promise<AkunSaldo[]> {
  const [akun, mulai] = await Promise.all([prisma.akAkun.findMany({ orderBy: { kode: "asc" } }), mulaiBuku()]);
  const d = awalHari(dari);
  const m = await mutasi(mulai && mulai > d ? mulai : d, akhirHari(sampai));
  return akun.map((a) => ({ kode: a.kode, nama: a.nama, tipe: a.tipe, saldo: m.get(a.kode) ?? 0 }));
}

/** Pilihan akun untuk form (akun induk tidak dipakai di jurnal). */
export async function akunPilihan() {
  const akun = await prisma.akAkun.findMany({ where: { aktif: true }, orderBy: { kode: "asc" }, select: { kode: true, nama: true, tipe: true, induk: true } });
  const induk = new Set(akun.map((a) => a.induk).filter(Boolean));
  return akun.filter((a) => !induk.has(a.kode)).map(({ kode, nama, tipe }) => ({ kode, nama, tipe }));
}

/** Rekening "Bayar dari" untuk pengeluaran: akun Kas & Bank BCA/BRI/Mandiri (bukan kas kasir, forex, saldo marketplace/web). */
export async function rekeningBayar() {
  return (await akunPilihan())
    .filter((a) => a.tipe === "BANK" && /\b(bca|bri|mandiri)\b/i.test(a.nama) && !/forex|\bkas\b|marketplace|website|shopee|tokopedia|usd/i.test(a.nama))
    .map(({ kode, nama }) => ({ kode, nama }));
}

/** Harga modal per SKU (huruf kecil): rata-rata nota Purchasing lolos QC (Rupiah); bila belum ada, HPP Accurate yang sudah cocok (status OK). */
export async function modalPerSku(): Promise<Map<string, number>> {
  // ponytail: modal Hub menang penuh atas HPP Accurate; rata-rata tertimbang gabungan (stok lama + beli baru) bila selisihnya terasa.
  const acc = await prisma.akHpp.findMany({ where: { status: "OK" }, select: { sku: true, hpp: true } });
  const rows = await prisma.rawProduct.findMany({ where: { status: "STOCK", currency: "IDR", sku: { not: null }, unitPrice: { gt: 0 } }, select: { sku: true, qty: true, unitPrice: true } });
  const t = new Map<string, { q: number; v: number }>();
  for (const r of rows) {
    const k = r.sku!.trim().toLowerCase();
    const x = t.get(k) ?? { q: 0, v: 0 };
    x.q += r.qty;
    x.v += r.qty * r.unitPrice;
    t.set(k, x);
  }
  const m = new Map(acc.map((h) => [h.sku, n(h.hpp)]));
  for (const [k, x] of t) if (x.q > 0) m.set(k, r2(x.v / x.q));
  return m;
}

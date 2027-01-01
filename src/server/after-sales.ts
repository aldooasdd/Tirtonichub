// After sales (retur / cancel / cashback) pesanan website & lainnya: label, pesan WA, penerima WA.
import { prisma } from "@/server/db";
import { sendGowa } from "@/server/wa";
import { BASE, kabar, nomor } from "@/server/pindah-barang";
import { shiftScheduleFor } from "@/server/attendance/shift-schedule";

export const JENIS = { RETUR: "Retur", CANCEL: "Cancel", CASHBACK: "Cashback" } as const;
export type Jenis = keyof typeof JENIS;
export const STATUS: Record<string, string> = {
  LINK: "Menunggu form customer",
  DIAJUKAN: "Diajukan customer",
  DITERIMA: "Barang diterima, menunggu cek",
  OK: "Lolos cek, diproses OS",
  DITOLAK: "Ditolak",
  SELESAI: "Selesai",
  BATAL: "Dibatalkan",
};
export const linkForm = (tok: string) => `${BASE}/as/${tok}`;
export const linkOs = `${BASE}/penjualan-online/after-sales`;
const rp = (n: number) => "Rp " + n.toLocaleString("id-ID");

type Row = { jenis: string; notaNo: string; nama: string | null; phone: string | null; branchId: string | null; catatan: string | null; nilai: number | null; tok: string };
const j = (r: Row) => JENIS[r.jenis as Jenis] ?? r.jenis;
const sapa = (r: Row) => `Halo Kak${r.nama ? " " + r.nama : ""}`;

/** Pesan yang disalin OS ke WA customer bersama link form. */
export const pesanLink = (r: Row) =>
  `${sapa(r)}, untuk pengajuan ${j(r).toLowerCase()} pesanan ${r.notaNo} silakan isi formulir berikut:\n${linkForm(r.tok)}\n\nMohon lengkapi alasan, foto barang, foto nota/invoice${r.jenis === "CASHBACK" ? "" : ", dan video unboxing"}. Setelah terkirim, kami kabari lewat WhatsApp ini. Terima kasih 🙏\n— Tirtonic`;

/** OS yang shift hari ini (jadwal kerja Hub); tidak ada jadwal → semua OS. */
export async function osShift(): Promise<string[]> {
  const os = await prisma.user.findMany({ where: { isActive: true, roles: { some: { role: { code: "ORDER_SPECIALIST" } } } }, select: { id: true, fullName: true, waNumber: true } });
  const hari = new Date(new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10) + "T00:00:00Z");
  const kerja: string[] = [];
  for (const u of os) if (await shiftScheduleFor(u, hari).catch(() => null)) kerja.push(u.waNumber);
  return (kerja.length ? kerja : os.map((u) => u.waNumber)).filter(Boolean);
}

const keCustomer = (r: Row, pesan: string) => (r.phone ? sendGowa(r.phone, pesan).catch(() => false) : Promise.resolve(false));

/** Customer kirim form. */
export async function kabarDiajukan(r: Row) {
  const lanjut = r.jenis === "CASHBACK"
    ? "Tim kami akan memeriksa pengajuan Kakak dan mengabari lewat WhatsApp ini."
    : "Silakan kirim barangnya kembali sesuai arahan admin kami. Kami kabari lagi setelah barang sampai.";
  await keCustomer(r, `${sapa(r)}, pengajuan ${j(r).toLowerCase()} pesanan ${r.notaNo} sudah kami terima. ${lanjut}\n— Tirtonic`);
  if (r.jenis === "CASHBACK") await kabar(await osShift(), `💸 Pengajuan cashback ${r.notaNo}${r.nama ? ` (${r.nama})` : ""} masuk. Cek & proses:\n${linkOs}`);
}

/** Sales POS terima barang: Stock Room cek, customer dikabari. */
export async function kabarDiterima(r: Row, cabang: string) {
  await kabar(await nomor({ roles: ["STOCK_ROOM"] }), `📦 Barang after sales datang di ${cabang}: ${j(r)} ${r.notaNo}${r.nama ? ` (${r.nama})` : ""}. Mohon dicek:\n${linkOs}`);
  await keCustomer(r, `${sapa(r)}, barang untuk pengajuan ${j(r).toLowerCase()} pesanan ${r.notaNo} sudah kami terima dan sedang dalam proses pengecekan. Kami kabari hasilnya segera.\n— Tirtonic`);
}

/** Stock Room selesai cek. */
export async function kabarDicek(r: Row, ok: boolean) {
  if (!ok) {
    await kabar(await osShift(), `❌ After sales ${j(r)} ${r.notaNo} ditolak Stock Room: ${r.catatan ?? "-"}\n${linkOs}`);
    await keCustomer(r, `${sapa(r)}, mohon maaf, pengajuan ${j(r).toLowerCase()} pesanan ${r.notaNo} belum bisa kami proses: ${r.catatan ?? "-"}. Admin kami akan menghubungi Kakak.\n— Tirtonic`);
    return;
  }
  const langkah = r.jenis === "RETUR"
    ? `Pilih barang tukar sesuai diskusi dengan customer:\n${BASE}/penjualan-online/tukar-barang?no=${encodeURIComponent(r.notaNo)}\nLalu tandai selesai:\n${linkOs}`
    : `Proses pengembalian dana lalu tandai selesai:\n${linkOs}`;
  await kabar(await osShift(), `✅ After sales ${j(r)} ${r.notaNo}${r.nama ? ` (${r.nama})` : ""} lolos cek Stock Room${r.catatan ? `: ${r.catatan}` : ""}.\n${langkah}`);
}

/** OS tandai selesai. */
export async function kabarSelesai(r: Row) {
  const isi = r.jenis === "RETUR"
    ? `barang pengganti untuk pesanan ${r.notaNo} sedang kami siapkan`
    : `dana ${r.nilai ? rp(r.nilai) + " " : ""}untuk pengajuan ${j(r).toLowerCase()} pesanan ${r.notaNo} sudah kami proses`;
  await keCustomer(r, `${sapa(r)}, ${isi}. Terima kasih sudah berbelanja di Tirtonic 🙏\n— Tirtonic`);
}

/** Catatan di kartu Finance / Rekap Penjualan per no nota. */
export async function catatanFinance(notaNos: string[]): Promise<Map<string, string>> {
  const rows = notaNos.length
    ? await prisma.afterSales.findMany({ where: { notaNo: { in: notaNos }, status: { notIn: ["LINK", "BATAL"] } }, orderBy: { createdAt: "asc" }, select: { notaNo: true, jenis: true, status: true, nilai: true } })
    : [];
  const m = new Map<string, string>();
  for (const r of rows) {
    const t = `After sales ${JENIS[r.jenis as Jenis] ?? r.jenis}: ${STATUS[r.status] ?? r.status}${r.nilai ? ` · dana ${rp(r.nilai)}` : ""}`;
    m.set(r.notaNo, m.has(r.notaNo) ? `${m.get(r.notaNo)} · ${t}` : t);
  }
  return m;
}

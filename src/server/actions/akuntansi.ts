"use server";

import ExcelJS from "exceljs";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireAk, requireAuth } from "@/server/auth/rbac";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import * as baca from "@/lib/akuntansi/baca-accurate";
import { siapkan, cocokkan } from "@/lib/akuntansi/cocok-nama";
import { r2, akumulasi, jurnalKas, KAS_JENIS, type Baris, type KasJenis } from "@/lib/akuntansi/aturan";
import { simpanJurnal, setSetting, petaSemua, jadiPeta, mulaiBuku, cutoff, awalHari, akhirHari, isTgl, n, tglWib } from "@/server/akuntansi";
import { posting, susutkan, SUMBER, type Sumber } from "@/server/akuntansi-otomatis";
import { METODE_MDR } from "@/lib/rekening";

/** Balik ke halaman dengan pesan (?ok= / ?err=). */
function balik(path: string, pesan: string, ok = true): never {
  const u = new URL(path, "http://x");
  u.searchParams.set(ok ? "ok" : "err", pesan.slice(0, 300));
  redirect(u.pathname + u.search);
}
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => Number(str(f, k).replace(/[^\d.-]/g, "")) || 0;

async function catat(action: string, after: unknown) {
  const ctx = await requireAuth();
  const { ip } = await clientMeta();
  await logActivity({ userId: ctx.userId, activeRole: ctx.activeRole, ip }, { action, entity: "Akuntansi", entityId: action, after: after as object }).catch(() => {});
}

// ---------- Impor ekspor Accurate ----------
const sel = (v: ExcelJS.CellValue): baca.Sel =>
  v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "object" ? ("result" in v ? ((v.result as baca.Sel) ?? null) : "richText" in v ? v.richText.map((x) => x.text).join("") : "text" in v ? String(v.text) : null) : (v as baca.Sel);

async function bacaXlsx(f: File): Promise<baca.Baris[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await f.arrayBuffer()) as ArrayBuffer);
  const rows: baca.Baris[] = [];
  wb.worksheets[0]?.eachRow({ includeEmpty: true }, (r) => {
    const v = r.values as ExcelJS.CellValue[];
    rows.push(Array.from({ length: v.length }, (_, i) => sel(v[i])));
  });
  return rows;
}

export async function imporAccurate(form: FormData) {
  const ctx = await requireAk("finance");
  const files = form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) balik("/akuntansi/impor", "Pilih file .xlsx dari Accurate.", false);
  const urut: baca.Jenis[] = ["akun", "neraca", "pemasok", "aset", "utang", "piutang", "persediaan"];
  const isi: { jenis: baca.Jenis | null; nama: string; rows: baca.Baris[] }[] = [];
  for (const f of files) {
    try {
      const rows = await bacaXlsx(f);
      isi.push({ jenis: baca.kenali(rows), nama: f.name, rows });
    } catch {
      isi.push({ jenis: null, nama: f.name, rows: [] });
    }
  }
  isi.sort((a, b) => urut.indexOf(a.jenis!) - urut.indexOf(b.jenis!));
  const hasil: string[] = [];
  for (const x of isi) {
    try {
      hasil.push(await imporSatu(x.jenis, x.rows, x.nama, ctx.userId));
    } catch (e) {
      hasil.push(`${x.nama}: gagal (${(e as Error).message})`);
    }
  }
  await catat("ak_impor", { hasil });
  revalidatePath("/akuntansi", "layout");
  balik("/akuntansi/impor", hasil.join(" · "));
}

async function imporSatu(jenis: baca.Jenis | null, rows: baca.Baris[], nama: string, userId: string): Promise<string> {
  if (jenis === "akun") {
    const a = baca.bacaAkun(rows);
    await prisma.$transaction(a.map((x) => prisma.akAkun.upsert({ where: { kode: x.kode }, create: x, update: { nama: x.nama, tipe: x.tipe, induk: x.induk, mataUang: x.mataUang } })));
    return `${a.length} akun`;
  }
  if (jenis === "neraca") {
    const { per, saldo } = baca.bacaNeraca(rows);
    if (!per) throw new Error("tanggal laporan tidak terbaca");
    const ada = new Set((await prisma.akAkun.findMany({ select: { kode: true } })).map((a) => a.kode));
    const hilang = saldo.filter((s) => !ada.has(s.kode));
    if (hilang.length) throw new Error(`akun belum ada: ${hilang.slice(0, 5).map((h) => h.kode).join(", ")}. Impor Daftar Akun dulu`);
    const total = r2(saldo.reduce((s, x) => s + x.saldo, 0));
    // Accurate menyimpan banyak desimal; dibulatkan 2 desimal per akun → jumlahnya bisa meleset sen. Sisa pembulatan masuk ekuitas saldo awal.
    const bulat = new Map(saldo.map((s) => [s.kode, r2(s.saldo)]));
    const sisa = r2([...bulat.values()].reduce((a, b) => a + b, 0));
    const modal = (await petaSemua()).get("modal");
    if (sisa && Math.abs(sisa) < 1 && modal && ada.has(modal)) bulat.set(modal, r2((bulat.get(modal) ?? 0) - sisa));
    await prisma.$transaction([prisma.akAkun.updateMany({ data: { saldoAwal: 0 } }), ...[...bulat].map(([kode, v]) => prisma.akAkun.update({ where: { kode }, data: { saldoAwal: v } }))]);
    await setSetting("cutoff", per.toISOString().slice(0, 10));
    return `saldo awal ${saldo.length} akun per ${per.toISOString().slice(0, 10)}${total ? ` (TIDAK seimbang, selisih ${total.toLocaleString("id-ID")})` : " (seimbang)"}`;
  }
  if (jenis === "pemasok") {
    const p = baca.bacaPemasok(rows);
    await prisma.$transaction(p.map((x) => prisma.akPemasok.upsert({ where: { kode: x.kode }, create: x, update: x })));
    return `${p.length} pemasok`;
  }
  if (jenis === "aset") {
    const a = baca.bacaAset(rows);
    const peta = await petaSemua();
    const akum = peta.get("aset:akum") ?? "12000604", beban = peta.get("aset:beban") ?? "600024";
    await prisma.$transaction(
      a.map((x) => {
        const d = { nama: x.nama, kategori: x.kategori, cabang: x.cabang, qty: Math.round(x.qty), tglPakai: x.tglPakai, harga: x.harga, nilaiSisa: x.nilaiSisa, umurBulan: x.umurBulan, akunAset: x.akunAset ?? "120003", akunAkum: x.akunAkum && x.akunAkum !== x.akunAset ? x.akunAkum : akum, akunBeban: x.akunBeban ?? beban };
        return prisma.akAset.upsert({ where: { kode: x.kode }, create: { kode: x.kode, ...d }, update: d });
      }),
    );
    return `${a.length} aset`;
  }
  if (jenis === "utang" || jenis === "piutang") {
    const f = baca.bacaFaktur(rows, jenis);
    const j = jenis === "utang" ? "BELI" : "JUAL";
    // Ganti faktur awal yang belum pernah dibayar di Hub; yang sudah ada pembayaran dibiarkan.
    await prisma.akFaktur.deleteMany({ where: { jenis: j, awal: true, bayar: { none: {} } } });
    const ada = new Set((await prisma.akFaktur.findMany({ where: { jenis: j }, select: { no: true } })).map((x) => x.no));
    const baru = f.filter((x) => !ada.has(x.no));
    await prisma.akFaktur.createMany({ data: baru.map((x) => ({ jenis: j, no: x.no, pihak: x.pihak || "-", tanggal: x.tanggal, jatuhTempo: x.jatuhTempo, total: x.total, sisaAwal: x.sisa, awal: true, userId })) });
    return `${baru.length} faktur ${jenis} awal (Rp${r2(f.reduce((s, x) => s + x.sisa, 0)).toLocaleString("id-ID")})`;
  }
  if (jenis === "persediaan") {
    // HPP hanya untuk varian Hub (punya SKU). Cocok lewat kode Accurate = SKU, atau nama barang (yang ragu dicek Finance).
    const { per, stok } = baca.bacaPersediaan(rows);
    const acc = new Map<string, { kode: string; nama: string; hpp: number }>();
    for (const x of stok) {
      const y = acc.get(x.kode);
      if (!y) acc.set(x.kode, { kode: x.kode, nama: x.nama, hpp: x.hpp ?? 0 });
      else if (!y.hpp && x.hpp) y.hpp = x.hpp;
    }
    const items = await prisma.marketplaceItem.findMany({ where: { purgedAt: null, deletedAt: null }, select: { sku: true, localSku: true, name: true, localName: true, variant: true } });
    const hub = new Map<string, { sku: string; nama: string; varian: string | null }>();
    for (const i of items) {
      const sku = (i.localSku ?? i.sku ?? "").trim().toLowerCase();
      if (sku && !hub.has(sku)) hub.set(sku, { sku, nama: i.localName ?? i.name, varian: i.variant });
    }
    const idx = siapkan([...acc.values()]);
    const lama = new Map((await prisma.akHpp.findMany({ where: { diputus: true } })).map((h) => [h.sku, h]));
    const tgl = (per ?? new Date()).toISOString().slice(0, 10);
    const data = [];
    let tanpaHpp = 0;
    for (const h of hub.values()) {
      const pasti = acc.get(h.sku);
      const c = pasti ? { acc: pasti, skor: 1, ragu: false, hub: `${h.nama}${h.varian ? ` · ${h.varian}` : ""}` } : cocokkan(h, idx);
      if (!c) continue;
      if (!(c.acc.hpp > 0)) {
        tanpaHpp++;
        continue;
      }
      const l = lama.get(h.sku);
      const tetap = l && l.kodeAcc === c.acc.kode; // keputusan Finance untuk pasangan yang sama dipertahankan
      data.push({ sku: h.sku, nama: c.hub.slice(0, 300), kodeAcc: c.acc.kode, namaAcc: c.acc.nama.slice(0, 300), hpp: c.acc.hpp, skor: c.skor, status: tetap ? l.status : c.ragu ? "CEK" : "OK", diputus: !!tetap, per: tgl });
    }
    await prisma.$transaction([prisma.akHpp.deleteMany(), prisma.akHpp.createMany({ data })]);
    const ok = data.filter((d) => d.status === "OK").length, cek = data.filter((d) => d.status === "CEK").length;
    return `HPP: ${ok} varian Hub cocok, ${cek} perlu dicek di HPP Barang, ${tanpaHpp} cocok tapi Accurate tidak punya HPP-nya (dari ${hub.size} varian ber-SKU)`;
  }
  return `${nama}: jenis file tidak dikenali`;
}

// ---------- Peta akun & posting ----------
export async function simpanPeta(form: FormData) {
  await requireAk("finance");
  const ops = [];
  for (const [k, v] of form.entries()) {
    if (k.startsWith("peta:")) ops.push(prisma.akSetting.upsert({ where: { key: k }, create: { key: k, value: String(v) }, update: { value: String(v) } }));
  }
  const kunciBaru = str(form, "kunciBaru"), akunBaru = str(form, "akunBaru");
  // MDR per metode (persen 0–10): input "mdr:QRIS", "mdr:Debit BCA", "mdr:Kredit BCA", dst.
  for (const m of METODE_MDR) {
    const v = str(form, `mdr:${m}`);
    if (v && Number(v) >= 0 && Number(v) <= 10) ops.push(prisma.akSetting.upsert({ where: { key: `mdr:${m}` }, create: { key: `mdr:${m}`, value: String(Number(v)) }, update: { value: String(Number(v)) } }));
  }
  if (kunciBaru && akunBaru) ops.push(prisma.akSetting.upsert({ where: { key: `peta:${kunciBaru}` }, create: { key: `peta:${kunciBaru}`, value: akunBaru }, update: { value: akunBaru } }));
  await prisma.$transaction(ops);
  await catat("ak_peta", { jumlah: ops.length });
  balik("/akuntansi/otomatis", "Peta akun disimpan.");
}

export async function jalankanPosting(form: FormData) {
  const balikKe = str(form, "balik") || "/akuntansi/otomatis";
  const cabang = str(form, "cabang") || null;
  const ctx = await requireAk(balikKe.startsWith("/akuntansi/kasir") ? "kasir" : balikKe.startsWith("/akuntansi/gudang") ? "gudang" : "finance");
  const dari = str(form, "dari"), sampai = str(form, "sampai");
  if (!isTgl(dari) || !isTgl(sampai)) balik(balikKe, "Tanggal tidak valid.", false);
  const sumber = form.getAll("sumber").map(String).filter((s): s is Sumber => s in SUMBER);
  if (!sumber.length) balik(balikKe, "Pilih sumber transaksi.", false);
  let pesan: string;
  try {
    const l = await posting({ dari: awalHari(dari), sampai: akhirHari(sampai), sumber, cabang, userId: ctx.userId });
    const kurang = Object.keys(l.kurang);
    pesan = `${l.dibuat} jurnal dibukukan` + (l.dilewati ? `, ${l.dilewati} dilewati (akun belum dipetakan: ${kurang.slice(0, 6).join(", ")})` : "") + (l.gagal.length ? `, ${l.gagal.length} gagal: ${l.gagal[0]}` : "") + (l.tanpaModal.length ? `, ${l.tanpaModal.length} barang belum punya harga modal (HPP belum dibukukan)` : "");
    await catat("ak_posting", { dari, sampai, sumber, cabang, dibuat: l.dibuat, dilewati: l.dilewati });
  } catch (e) {
    balik(balikKe, (e as Error).message, false);
  }
  revalidatePath("/akuntansi", "layout");
  balik(balikKe, pesan);
}

// ---------- Jurnal manual ----------
export async function simpanJurnalManual(input: { tanggal: string; ket: string; baris: Baris[] }): Promise<{ ok: boolean; message?: string }> {
  const ctx = await requireAk("finance");
  if (!isTgl(input.tanggal)) return { ok: false, message: "Tanggal tidak valid." };
  if (!input.ket.trim()) return { ok: false, message: "Isi keterangan." };
  try {
    const baris = input.baris.filter((b) => b.akun && (b.debit || b.kredit)).map((b) => ({ akun: b.akun, debit: Math.max(0, Number(b.debit) || 0), kredit: Math.max(0, Number(b.kredit) || 0), ket: b.ket }));
    await simpanJurnal({ tanggal: awalHari(input.tanggal), ket: input.ket.trim(), sumber: "MANUAL", baris, userId: ctx.userId });
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  await catat("ak_jurnal_manual", input);
  revalidatePath("/akuntansi", "layout");
  return { ok: true };
}

export async function hapusJurnal(form: FormData) {
  await requireAk("finance");
  const id = str(form, "id");
  const j = await prisma.akJurnal.findUnique({ where: { id }, select: { sumber: true, no: true } });
  // Jurnal faktur/bayar ikut dokumennya; yang otomatis dibuat ulang lewat posting.
  if (!j || ["FAKTUR_BELI", "FAKTUR_JUAL", "BAYAR"].includes(j.sumber)) balik("/akuntansi/jurnal", "Jurnal ini dihapus lewat fakturnya.", false);
  await prisma.akJurnal.delete({ where: { id } });
  await catat("ak_hapus_jurnal", j);
  revalidatePath("/akuntansi", "layout");
  balik("/akuntansi/jurnal", `Jurnal ${j.no} dihapus.`);
}

// ---------- Akun ----------
export async function tambahAkun(form: FormData) {
  await requireAk("finance");
  const kode = str(form, "kode"), nama = str(form, "nama"), tipe = str(form, "tipe"), induk = str(form, "induk") || null;
  if (!/^\d{3,12}$/.test(kode) || !nama || !tipe) balik("/akuntansi/akun", "Isi kode (angka), nama, dan tipe.", false);
  if (await prisma.akAkun.findUnique({ where: { kode } })) balik("/akuntansi/akun", `Kode ${kode} sudah dipakai.`, false);
  await prisma.akAkun.create({ data: { kode, nama, tipe, induk } });
  await catat("ak_tambah_akun", { kode, nama, tipe });
  balik("/akuntansi/akun", `Akun ${kode} ${nama} ditambahkan.`);
}

export async function ubahAkun(form: FormData) {
  await requireAk("finance");
  const kode = str(form, "kode"), nama = str(form, "nama"), tipe = str(form, "tipe"), induk = str(form, "induk") || null;
  const hal = `/akuntansi/akun?ubah=${kode}`;
  if (!nama || !tipe) balik(hal, "Isi nama dan tipe.", false);
  if (induk === kode) balik(hal, "Akun tidak bisa jadi induk dirinya sendiri.", false);
  await prisma.akAkun.update({ where: { kode }, data: { nama, tipe, induk, aktif: form.get("aktif") === "on" } });
  await catat("ak_ubah_akun", { kode, nama, tipe });
  revalidatePath("/akuntansi", "layout");
  balik("/akuntansi/akun", `Akun ${kode} ${nama} disimpan.`);
}

/** Hapus hanya akun yang belum pernah dipakai (tanpa jurnal, sub-akun, saldo awal, peta). Yang sudah dipakai: nonaktifkan. */
export async function hapusAkun(form: FormData) {
  await requireAk("finance");
  const kode = str(form, "kode");
  const a = await prisma.akAkun.findUnique({ where: { kode } });
  if (!a) balik("/akuntansi/akun", "Akun tidak ada.", false);
  const [jurnal, anak, peta, aset] = await Promise.all([
    prisma.akJurnalBaris.count({ where: { akun: kode } }),
    prisma.akAkun.count({ where: { induk: kode } }),
    prisma.akSetting.count({ where: { key: { startsWith: "peta:" }, value: kode } }),
    prisma.akAset.count({ where: { OR: [{ akunAset: kode }, { akunAkum: kode }, { akunBeban: kode }] } }),
  ]);
  const alasan = [jurnal && `${jurnal} baris jurnal`, anak && `${anak} sub-akun`, n(a.saldoAwal) && "saldo awal", peta && "peta akun", aset && "aset tetap"].filter(Boolean);
  if (alasan.length) balik(`/akuntansi/akun?ubah=${kode}`, `Tidak bisa dihapus, masih dipakai: ${alasan.join(", ")}. Nonaktifkan saja.`, false);
  await prisma.akAkun.delete({ where: { kode } });
  await catat("ak_hapus_akun", { kode, nama: a.nama });
  revalidatePath("/akuntansi", "layout");
  balik("/akuntansi/akun", `Akun ${kode} ${a.nama} dihapus.`);
}

// ---------- Faktur & pembayaran ----------
export async function buatFaktur(form: FormData) {
  const ctx = await requireAk("finance");
  const jenis = str(form, "jenis") === "JUAL" ? "JUAL" : "BELI";
  const hal = jenis === "BELI" ? "/akuntansi/utang" : "/akuntansi/piutang";
  const no = str(form, "no"), pihak = str(form, "pihak"), tanggal = str(form, "tanggal"), jt = str(form, "jatuhTempo"), akunLawan = str(form, "akunLawan");
  const dpp = num(form, "dpp"), ppn = num(form, "ppn");
  if (!no || !pihak || !isTgl(tanggal) || dpp <= 0 || !akunLawan) balik(hal, "Lengkapi nomor, pihak, tanggal, nilai, dan akun.", false);
  if (await prisma.akFaktur.findUnique({ where: { jenis_no: { jenis, no } } })) balik(hal, `Faktur ${no} sudah ada.`, false);
  const peta = await petaSemua();
  const total = r2(dpp + ppn);
  const pokok = jenis === "BELI" ? peta.get("utang") : peta.get("piutang");
  const pajak = jenis === "BELI" ? peta.get("ppnmasukan") : peta.get("ppnkeluaran");
  if (!pokok || (ppn && !pajak)) balik(hal, "Petakan akun utang/piutang & PPN dulu di Jurnal Otomatis.", false);
  const f = await prisma.akFaktur.create({ data: { jenis, no, pihak, tanggal: awalHari(tanggal), jatuhTempo: isTgl(jt) ? awalHari(jt) : null, total, ket: str(form, "ket") || null, userId: ctx.userId } });
  const baris: Baris[] =
    jenis === "BELI"
      ? [{ akun: akunLawan, debit: dpp, kredit: 0 }, ...(ppn ? [{ akun: pajak!, debit: ppn, kredit: 0 }] : []), { akun: pokok!, debit: 0, kredit: total }]
      : [{ akun: pokok!, debit: total, kredit: 0 }, { akun: akunLawan, debit: 0, kredit: dpp }, ...(ppn ? [{ akun: pajak!, debit: 0, kredit: ppn }] : [])];
  try {
    await simpanJurnal({ tanggal: f.tanggal, ket: `Faktur ${jenis === "BELI" ? "pembelian" : "penjualan"} ${no} · ${pihak}`, sumber: jenis === "BELI" ? "FAKTUR_BELI" : "FAKTUR_JUAL", refId: f.id, baris, userId: ctx.userId });
  } catch (e) {
    await prisma.akFaktur.delete({ where: { id: f.id } });
    balik(hal, (e as Error).message, false);
  }
  await catat("ak_faktur", { jenis, no, pihak, total });
  revalidatePath("/akuntansi", "layout");
  balik(hal, `Faktur ${no} disimpan.`);
}

export async function bayarFaktur(form: FormData) {
  const ctx = await requireAk("finance");
  const f = await prisma.akFaktur.findUnique({ where: { id: str(form, "fakturId") }, include: { bayar: true } });
  const hal = f?.jenis === "JUAL" ? "/akuntansi/piutang" : "/akuntansi/utang";
  const tanggal = str(form, "tanggal"), akunKas = str(form, "akunKas"), jumlah = num(form, "jumlah");
  if (!f || !isTgl(tanggal) || !akunKas || jumlah <= 0) balik(hal, "Lengkapi tanggal, jumlah, dan akun kas/bank.", false);
  const sisa = r2((f.awal ? n(f.sisaAwal) : n(f.total)) - f.bayar.reduce((s, b) => s + n(b.jumlah), 0));
  if (jumlah > sisa + 0.01) balik(hal, `Melebihi sisa Rp${sisa.toLocaleString("id-ID")}.`, false);
  const peta = await petaSemua();
  const pokok = f.jenis === "BELI" ? peta.get("utang") : peta.get("piutang");
  if (!pokok) balik(hal, "Petakan akun utang/piutang dulu.", false);
  const b = await prisma.akBayar.create({ data: { fakturId: f.id, tanggal: awalHari(tanggal), jumlah, akunKas, userId: ctx.userId } });
  try {
    await simpanJurnal({
      tanggal: b.tanggal,
      ket: `${f.jenis === "BELI" ? "Bayar" : "Terima"} ${f.no} · ${f.pihak}`,
      sumber: "BAYAR",
      refId: b.id,
      baris: f.jenis === "BELI" ? [{ akun: pokok!, debit: jumlah, kredit: 0 }, { akun: akunKas, debit: 0, kredit: jumlah }] : [{ akun: akunKas, debit: jumlah, kredit: 0 }, { akun: pokok!, debit: 0, kredit: jumlah }],
      userId: ctx.userId,
    });
  } catch (e) {
    await prisma.akBayar.delete({ where: { id: b.id } });
    balik(hal, (e as Error).message, false);
  }
  await catat("ak_bayar", { no: f.no, jumlah, akunKas });
  revalidatePath("/akuntansi", "layout");
  balik(hal, `Pembayaran ${f.no} Rp${jumlah.toLocaleString("id-ID")} dicatat.`);
}

export async function hapusFaktur(form: FormData) {
  await requireAk("finance");
  const f = await prisma.akFaktur.findUnique({ where: { id: str(form, "id") }, include: { bayar: true } });
  const hal = f?.jenis === "JUAL" ? "/akuntansi/piutang" : "/akuntansi/utang";
  if (!f) balik(hal, "Faktur tidak ada.", false);
  await prisma.$transaction([
    prisma.akJurnal.deleteMany({ where: { OR: [{ sumber: { in: ["FAKTUR_BELI", "FAKTUR_JUAL"] }, refId: f.id }, { sumber: "BAYAR", refId: { in: f.bayar.map((b) => b.id) } }] } }),
    prisma.akFaktur.delete({ where: { id: f.id } }),
  ]);
  await catat("ak_hapus_faktur", { no: f.no });
  revalidatePath("/akuntansi", "layout");
  balik(hal, `Faktur ${f.no} dihapus beserta jurnalnya.`);
}

// ---------- Penyusutan aset ----------
async function jurnalSusut(baris: Baris[], tanggal: Date, refId: string, ket: string, userId: string) {
  await simpanJurnal({ tanggal, ket, sumber: "PENYUSUTAN", refId, baris, userId });
}

export async function bukukanPenyusutan(form: FormData) {
  const ctx = await requireAk("finance");
  const bulan = str(form, "bulan"); // YYYY-MM
  if (!/^\d{4}-\d{2}$/.test(bulan)) balik("/akuntansi/aset", "Pilih bulan.", false);
  let ada = false;
  try {
    ada = await susutkan(bulan, ctx.userId);
  } catch (e) {
    balik("/akuntansi/aset", (e as Error).message, false);
  }
  if (!ada) balik("/akuntansi/aset", "Tidak ada penyusutan bulan ini.", false);
  await catat("ak_penyusutan", { bulan });
  revalidatePath("/akuntansi", "layout");
  balik("/akuntansi/aset", `Penyusutan ${bulan} dibukukan.`);
}

/** Akumulasi yang belum pernah dibukukan di Accurate s/d tanggal saldo awal (keputusan Finance). */
export async function bukukanTertinggal() {
  const ctx = await requireAk("finance");
  const [c, mulai] = [await cutoff(), await mulaiBuku()];
  if (!c || !mulai) balik("/akuntansi/aset", "Impor neraca dulu.", false);
  const per = new Date(`${c}T00:00:00Z`);
  const akhirBulanLalu = new Date(Date.UTC(per.getUTCFullYear(), per.getUTCMonth(), 0));
  const aset = await prisma.akAset.findMany({ where: { aktif: true } });
  const baris: Baris[] = [];
  for (const a of aset) {
    const s = akumulasi({ harga: n(a.harga), nilaiSisa: n(a.nilaiSisa), umurBulan: a.umurBulan, tglPakai: a.tglPakai }, akhirBulanLalu);
    if (s > 0) baris.push({ akun: a.akunBeban, debit: s, kredit: 0 }, { akun: a.akunAkum, debit: 0, kredit: s });
  }
  if (!baris.length) balik("/akuntansi/aset", "Tidak ada penyusutan tertinggal.", false);
  try {
    await jurnalSusut(baris, mulai, "tertinggal", `Penyusutan tertinggal s/d ${tglWib(new Date(akhirBulanLalu.getTime() + 12 * 3600_000))} (belum dibukukan di Accurate)`, ctx.userId);
  } catch (e) {
    balik("/akuntansi/aset", (e as Error).message, false);
  }
  await catat("ak_penyusutan_tertinggal", {});
  revalidatePath("/akuntansi", "layout");
  balik("/akuntansi/aset", "Penyusutan tertinggal dibukukan.");
}

// ---------- HPP barang: keputusan Finance untuk pasangan ragu ----------
export async function putuskanHpp(form: FormData) {
  await requireAk("finance");
  const status = str(form, "status") === "OK" ? "OK" : "TOLAK";
  const skus = form.getAll("sku").map(String).filter(Boolean);
  if (skus.length) await prisma.akHpp.updateMany({ where: { sku: { in: skus } }, data: { status, diputus: true } });
  await catat("ak_hpp_putus", { status, jumlah: skus.length });
  revalidatePath("/akuntansi/hpp");
  balik(str(form, "balik") || "/akuntansi/hpp", `${skus.length} pasangan ${status === "OK" ? "dipakai" : "ditolak"}.`);
}

// ---------- Kas & bank: transfer antar rekening, DP, refund, cashback, uang masuk/keluar lain ----------
export async function transaksiKas(form: FormData) {
  const ctx = await requireAk("finance");
  const jenis = str(form, "jenis") as KasJenis;
  const tanggal = str(form, "tanggal"), kas = str(form, "kas"), ke = str(form, "ke") || null;
  const jumlah = num(form, "jumlah"), biaya = num(form, "biaya");
  if (!(jenis in KAS_JENIS) || !isTgl(tanggal) || !kas || jumlah <= 0) balik("/akuntansi/kas", "Lengkapi jenis, tanggal, rekening, dan jumlah.", false);
  const h = jurnalKas({ jenis, tanggal: awalHari(tanggal), kas, ke, jumlah, biaya, ket: str(form, "ket") }, jadiPeta(await petaSemua()));
  if (!h.draft) balik("/akuntansi/kas", `Lengkapi: ${h.kurang.join(", ")}.`, false);
  try {
    await simpanJurnal({ ...h.draft, sumber: "KAS", refId: crypto.randomUUID(), userId: ctx.userId });
  } catch (e) {
    balik("/akuntansi/kas", (e as Error).message, false);
  }
  await catat("ak_kas", { jenis, jumlah });
  revalidatePath("/akuntansi", "layout");
  balik("/akuntansi/kas", `${KAS_JENIS[jenis]} dibukukan.`);
}

// ---------- Aset tetap / tak berwujud / biaya dibayar dimuka baru ----------
export async function tambahAset(form: FormData) {
  const ctx = await requireAk("finance");
  const nama = str(form, "nama"), tgl = str(form, "tglPakai"), akunAset = str(form, "akunAset"), akunBeban = str(form, "akunBeban"), bayar = str(form, "bayar");
  const harga = num(form, "harga"), umurBulan = Math.round(num(form, "umurBulan"));
  // Biaya dibayar dimuka (sewa, hosting) & aset tak berwujud tanpa akun akumulasi: dibebankan langsung mengurangi akun asetnya.
  const akunAkum = str(form, "akunAkum") || akunAset;
  if (!nama || !isTgl(tgl) || !akunAset || !akunBeban || !bayar || harga <= 0 || umurBulan <= 0) balik("/akuntansi/aset", "Lengkapi nama, tanggal, nilai, umur, akun, dan dibayar dari.", false);
  const kode = `HUB-${Date.now().toString(36).toUpperCase()}`;
  const a = await prisma.akAset.create({ data: { kode, nama, kategori: str(form, "kategori") || null, cabang: null, qty: 1, tglPakai: awalHari(tgl), harga, nilaiSisa: 0, umurBulan, akunAset, akunAkum, akunBeban, aktif: true } });
  try {
    await simpanJurnal({ tanggal: a.tglPakai, ket: `Perolehan ${nama}`, sumber: "ASET", refId: a.id, baris: [{ akun: akunAset, debit: harga, kredit: 0 }, { akun: bayar, debit: 0, kredit: harga }], userId: ctx.userId });
  } catch (e) {
    await prisma.akAset.delete({ where: { id: a.id } });
    balik("/akuntansi/aset", (e as Error).message, false);
  }
  await catat("ak_aset", { nama, harga });
  revalidatePath("/akuntansi", "layout");
  balik("/akuntansi/aset", `${nama} dicatat. Penyusutan/amortisasi dibukukan otomatis tiap awal bulan.`);
}

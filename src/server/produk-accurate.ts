import { logActivity } from "@/server/activity-log";
// Produk Accurate: tarik semua barang (nama, barcode, harga, stok per gudang, foto) dari Accurate Online lewat API Token.
// Env: ACCURATE_API_TOKEN + ACCURATE_SIGNATURE_SECRET (Area Developer → Aplikasi Tirtonichub → API Token).
import { createHmac } from "node:crypto";
import { prisma } from "@/server/db";
import { Prisma } from "@/generated/prisma";
import { putObject } from "@/server/storage";
import { gabungAccurate, type ItemAcc, type Baris } from "@/lib/produk-accurate";

const KUNCI = "produk-accurate:sinkron";
// ponytail: host data usaha Tirtonic tetap (hasil api-token.do); baca ulang dari api-token.do kalau Accurate memindah DB.
const HOST = process.env.ACCURATE_HOST ?? "https://iris.accurate.id";

function header() {
  const ts = String(Date.now());
  return {
    Authorization: `Bearer ${process.env.ACCURATE_API_TOKEN}`,
    "X-Api-Timestamp": ts,
    "X-Api-Signature": createHmac("sha256", process.env.ACCURATE_SIGNATURE_SECRET ?? "").update(ts).digest("base64"),
  };
}

// ponytail: panggilan berurutan + jeda 150 ms = jauh di bawah batas Accurate (8/detik).
const jeda = () => new Promise((r) => setTimeout(r, 150));
export async function api<T>(path: string): Promise<{ d: T; sp?: { pageCount: number } }> {
  for (let coba = 1; ; coba++) {
    await jeda();
    const r = await fetch(`${HOST}/accurate/api${path}`, { headers: header() });
    const j = await r.json().catch(() => null);
    if (r.ok && j?.s) return j;
    if (coba >= 3) throw new Error(`Accurate ${path.split("?")[0]}: ${r.status} ${JSON.stringify(j?.d ?? "").slice(0, 200)}`);
    await new Promise((res) => setTimeout(res, 2000 * coba));
  }
}

/** Tulis barcode (upcNo) ke barang Accurate. Hanya dipanggil dari aksi "Isi barcode" (sudah dicek kosong & tidak dobel). */
export async function simpanUpcAccurate(id: number, upc: string): Promise<void> {
  if (!process.env.ACCURATE_API_TOKEN || !process.env.ACCURATE_SIGNATURE_SECRET) throw new Error("API Accurate belum diatur.");
  const r = await fetch(`${HOST}/accurate/api/item/save.do`, {
    method: "POST",
    headers: { ...header(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ id: String(id), upcNo: upc }),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.s || j?.r?.upcNo !== upc) throw new Error(`Accurate menolak: ${JSON.stringify(j?.d ?? r.status).slice(0, 200)}`);
}

/** Buat barang baru (persediaan) di Accurate. Kode Barang dari penomoran otomatis Accurate; akun ikut kategori.
 *  stok > 0 → saldo awal per gudang (harga modal = unitCost). Hasil `stokMasuk` = total stok yang tercatat Accurate (cek saldo awal benar masuk). */
export async function buatItemAccurate(b: { name: string; kategori: string; satuan: string; harga: number; upc: string | null; modal?: number; stok?: { gudang: string; qty: number }[] }): Promise<{ id: number; no: string; stokMasuk: number }> {
  if (!process.env.ACCURATE_API_TOKEN || !process.env.ACCURATE_SIGNATURE_SECRET) throw new Error("API Accurate belum diatur.");
  const body = new URLSearchParams({ itemType: "INVENTORY", name: b.name, itemCategoryName: b.kategori, unit1Name: b.satuan, unitPrice: String(b.harga) });
  if (b.upc) body.set("upcNo", b.upc);
  const tgl = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10).split("-").reverse().join("/"); // dd/MM/yyyy WIB
  (b.stok ?? []).filter((x) => x.qty > 0).forEach((x, i) => {
    body.set(`detailOpenBalance[${i}].warehouseName`, x.gudang);
    body.set(`detailOpenBalance[${i}].quantity`, String(x.qty));
    body.set(`detailOpenBalance[${i}].unitCost`, String(b.modal ?? 0));
    body.set(`detailOpenBalance[${i}].asOf`, tgl);
  });
  const r = await fetch(`${HOST}/accurate/api/item/save.do`, { method: "POST", headers: { ...header(), "Content-Type": "application/x-www-form-urlencoded" }, body });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.s || !j?.r?.id) throw new Error(`Accurate menolak: ${JSON.stringify(j?.d ?? r.status).slice(0, 200)}`);
  const id = Number(j.r.id);
  const d = await api<{ totalUnit1Quantity?: number }>(`/item/detail.do?id=${id}`).catch(() => null);
  return { id, no: String(j.r.no), stokMasuk: Number(d?.d?.totalUnit1Quantity ?? 0) };
}

export async function semuaHalaman<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1, total = 1; page <= total; page++) {
    const j = await api<T[]>(`${path}&sp.pageSize=100&sp.page=${page}`);
    out.push(...j.d);
    total = j.sp?.pageCount ?? 1;
  }
  return out;
}

export type StatusSinkron = { at: string; jalan?: boolean; jumlah?: number; foto?: number; error?: string };

export async function statusSinkron(): Promise<StatusSinkron | null> {
  const s = await prisma.akSetting.findUnique({ where: { key: KUNCI } });
  return s ? (JSON.parse(s.value) as StatusSinkron) : null;
}
const simpanStatus = (v: StatusSinkron) =>
  prisma.akSetting.upsert({ where: { key: KUNCI }, create: { key: KUNCI, value: JSON.stringify(v) }, update: { value: JSON.stringify(v) } });

// ponytail: barang yang dihapus user di Hub (sudah tidak ada) = daftar id di AkSetting; sinkron tetap jalan, halaman & Pasangkan Tag menyembunyikannya.
const KUNCI_HAPUS = "produk-accurate:hapus";
export async function idDihapus(): Promise<number[]> {
  const s = await prisma.akSetting.findUnique({ where: { key: KUNCI_HAPUS } });
  return s ? (JSON.parse(s.value) as number[]) : [];
}
export async function setDihapus(ids: number[], hapus: boolean): Promise<void> {
  const now = new Set(await idDihapus());
  for (const id of ids) if (hapus) now.add(id); else now.delete(id);
  const value = JSON.stringify([...now]);
  await prisma.akSetting.upsert({ where: { key: KUNCI_HAPUS }, create: { key: KUNCI_HAPUS, value }, update: { value } });
}

let jalan = false;

/** Sinkron penuh. ~70 halaman barang + 3 gudang × ~70 halaman stok, lalu unduh foto yang baru/berganti saja. */
export async function sinkronProdukAccurate(): Promise<void> {
  if (jalan || !process.env.ACCURATE_API_TOKEN || !process.env.ACCURATE_SIGNATURE_SECRET) return;
  jalan = true;
  const mulai = new Date().toISOString();
  try {
    await simpanStatus({ at: mulai, jalan: true });
    const items = await semuaHalaman<ItemAcc>("/item/list.do?fields=id,no,name,upcNo,unitPrice,detailItemImage&filter.suspended=false");
    const gudang = (await api<{ id: number; name: string; suspended: boolean }[]>("/warehouse/list.do?fields=id,name,suspended&sp.pageSize=100")).d.filter((g) => !g.suspended);
    const stok: { gudang: string; id: number; quantity: number }[] = [];
    for (const g of gudang) {
      for (const s of await semuaHalaman<{ id: number; quantity: number }>(`/item/list-stock.do?warehouseId=${g.id}`)) if (s.quantity) stok.push({ gudang: g.name, id: s.id, quantity: s.quantity });
    }
    const baris = gabungAccurate(items, stok);

    const lama = new Map((await prisma.produkAccurate.findMany({ select: { id: true, fotoAcc: true, fotoKey: true } })).map((p) => [p.id, p]));
    const now = new Date();
    // ponytail: tulis ulang semua baris per 200 dalam transaksi; cukup untuk ~7 ribu barang.
    for (let i = 0; i < baris.length; i += 200) {
      await prisma.$transaction(
        baris.slice(i, i + 200).map((b) => {
          const l = lama.get(b.id);
          const data = { ...dataBaris(b), fotoKey: l && l.fotoAcc === b.fotoAcc ? l.fotoKey : null, aktif: true, syncedAt: now };
          return prisma.produkAccurate.upsert({ where: { id: b.id }, create: { id: b.id, ...data }, update: data });
        }),
      );
    }
    await prisma.produkAccurate.updateMany({ where: { syncedAt: { lt: now } }, data: { aktif: false } }); // dinonaktifkan/dihapus di Accurate

    // Foto: hanya yang belum punya salinan.
    const perlu = await prisma.produkAccurate.findMany({ where: { aktif: true, fotoAcc: { not: null }, fotoKey: null }, select: { id: true, fotoAcc: true } });
    let foto = 0;
    for (const p of perlu) {
      try {
        await jeda();
        const r = await fetch(HOST + p.fotoAcc!, { headers: header() });
        if (!r.ok) continue;
        const key = `produk-accurate/${p.id}-${p.fotoAcc!.split("/").pop()}`;
        await putObject(key, Buffer.from(await r.arrayBuffer()), r.headers.get("content-type") ?? "image/jpeg");
        await prisma.produkAccurate.update({ where: { id: p.id }, data: { fotoKey: key } });
        foto++;
      } catch { /* foto gagal → dicoba lagi sinkron berikutnya */ }
    }
    await simpanStatus({ at: new Date().toISOString(), jumlah: baris.length, foto });
  } catch (e) {
    console.error("[produk-accurate]", e);
    await simpanStatus({ at: mulai, error: e instanceof Error ? e.message : String(e) }).catch(() => {});
  } finally {
    jalan = false;
  }
}

const dataBaris = (b: Baris) => ({ no: b.no, upc: b.upc, name: b.name, harga: b.harga, stok: b.stok, fotoAcc: b.fotoAcc });

/** Dipanggil tiap jam dari instrumentation: sinkron bila terakhir berhasil > 12 jam lalu. */
export async function sinkronBilaPerlu(): Promise<void> {
  const s = await statusSinkron().catch(() => null);
  if (s && !s.error && !s.jalan && Date.now() - Date.parse(s.at) < 12 * 3600_000) return;
  await sinkronProdukAccurate();
}

/** Pemindahan Barang Accurate 2 langkah lewat gudang "Transit (AOL System)":
 *  TRANSFER_OUT (asal → Transit) saat dikirim, TRANSFER_IN (Transit → tujuan, merujuk no. OUT) saat diterima. Hasil: no. dokumen Accurate. */
/** Cabang Accurate pemilik gudang ("Gudang Jogja" → "Tirtonic Cabang Jogja"). Wajib di setiap transaksi: user API punya akses >1 cabang. */
const cabangAcc = (gudang: string) => { const k = gudang.match(/Jogja|Solo|Semarang/i)?.[0]; return k ? `Tirtonic Cabang ${k[0].toUpperCase()}${k.slice(1).toLowerCase()}` : (process.env.ACCURATE_CABANG ?? "Tirtonic Cabang Jogja"); };

export async function pemindahanAccurate(b: { jenis: "TRANSFER_OUT" | "TRANSFER_IN"; gudang: string; gudangRef: string; dariNo?: string; ket: string; items: { no: string; qty: number }[] }): Promise<string> {
  if (!process.env.ACCURATE_API_TOKEN || !process.env.ACCURATE_SIGNATURE_SECRET) throw new Error("API Accurate belum diatur.");
  const tgl = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10).split("-").reverse().join("/");
  const body = new URLSearchParams({ itemTransferType: b.jenis, transDate: tgl, warehouseName: b.gudang, referenceWarehouseName: b.gudangRef, description: b.ket.slice(0, 250) });
  // ponytail: nama parameter rujukan OUT belum diuji ke Accurate; gagal → accError tampil di detail + tombol ulang.
  body.set("branchName", cabangAcc(b.gudang));
  if (b.dariNo) body.set("fromItemTransferNumber", b.dariNo);
  b.items.forEach((x, i) => {
    body.set(`detailItem[${i}].itemNo`, x.no);
    body.set(`detailItem[${i}].quantity`, String(x.qty));
    if (b.dariNo) body.set(`detailItem[${i}].fromItemTransferNumber`, b.dariNo);
  });
  const r = await fetch(`${HOST}/accurate/api/item-transfer/save.do`, { method: "POST", headers: { ...header(), "Content-Type": "application/x-www-form-urlencoded" }, body });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.s || !j?.r?.number) throw new Error(`Accurate menolak: ${JSON.stringify(j?.d ?? r.status).slice(0, 250)}`);
  return String(j.r.number);
}

/** Stok per gudang + harga modal rata-rata terbaru langsung dari Accurate (bukan salinan sinkron). */
export async function stokItemAccurate(id: number): Promise<{ no: string; name: string; modal: number; stok: Record<string, number> }> {
  const d = (await api<{ no: string; name: string; balanceUnitCost?: number; detailWarehouseData?: { name: string; balance: number }[] }>(`/item/detail.do?id=${id}`)).d;
  return { no: d.no, name: d.name, modal: Number(d.balanceUnitCost ?? 0), stok: Object.fromEntries((d.detailWarehouseData ?? []).filter((w) => w.balance).map((w) => [w.name, Number(w.balance)])) };
}

/** Penyesuaian Persediaan Accurate. Akun lawan sama dengan yang dipakai staf (300001 Equitas Saldo Awal), bisa diganti env ACCURATE_AKUN_PENYESUAIAN. Hasil: no. dokumen. */
export async function penyesuaianAccurate(b: { no: string; modal: number; ket: string; baris: { gudang: string; selisih: number }[] }): Promise<string> {
  if (!process.env.ACCURATE_API_TOKEN || !process.env.ACCURATE_SIGNATURE_SECRET) throw new Error("API Accurate belum diatur.");
  const tgl = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10).split("-").reverse().join("/");
  // Satu dokumen per cabang Accurate (gudang Jogja → cabang Jogja, dst).
  const per = new Map<string, typeof b.baris>();
  for (const x of b.baris) per.set(cabangAcc(x.gudang), [...(per.get(cabangAcc(x.gudang)) ?? []), x]);
  const nomor: string[] = [];
  for (const [cabang, baris] of per) {
    const body = new URLSearchParams({ transDate: tgl, branchName: cabang, description: b.ket.slice(0, 250), adjustmentAccountNo: process.env.ACCURATE_AKUN_PENYESUAIAN ?? "300001" });
    baris.forEach((x, i) => {
      body.set(`detailItem[${i}].itemNo`, b.no);
      body.set(`detailItem[${i}].warehouseName`, x.gudang);
      body.set(`detailItem[${i}].itemAdjustmentType`, x.selisih > 0 ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT");
      body.set(`detailItem[${i}].quantity`, String(Math.abs(x.selisih)));
      if (x.selisih > 0) body.set(`detailItem[${i}].unitCost`, String(b.modal));
    });
    const r = await fetch(`${HOST}/accurate/api/item-adjustment/save.do`, { method: "POST", headers: { ...header(), "Content-Type": "application/x-www-form-urlencoded" }, body });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.s || !j?.r?.number) throw new Error(`Accurate menolak (${cabang}${nomor.length ? `; sudah tersimpan ${nomor.join(", ")}` : ""}): ${JSON.stringify(j?.d ?? r.status).slice(0, 250)}`);
    nomor.push(String(j.r.number));
  }
  return nomor.join(", ");
}

const GUDANG_EDIT = ["Gudang Jogja", "Gudang Solo", "Gudang Semarang"];
/** Inti Edit stok ke Accurate (tanpa cek akses — pemanggil wajib cek). Juga dipakai Pasangkan Tag untuk barang tanpa listing marketplace. */
export async function stokKeAccurate(ctx: Parameters<typeof logActivity>[0], id: number, target: Record<string, number>, modalBaru?: number): Promise<{ ok: boolean; message: string; stok?: Record<string, number> }> {
  for (const [g, q] of Object.entries(target)) {
    if (!GUDANG_EDIT.includes(g)) return { ok: false, message: "Gudang tidak dikenal." };
    if (!Number.isFinite(q) || q < 0 || q > 9999 || Math.round(q * 2) !== q * 2) return { ok: false, message: "Stok 0–9999 (kelipatan 0,5)." };
  }
  let cur: Awaited<ReturnType<typeof stokItemAccurate>>;
  try {
    cur = await stokItemAccurate(Number(id));
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const baris = Object.entries(target).map(([gudang, q]) => ({ gudang, selisih: q - (cur.stok[gudang] ?? 0) })).filter((b) => b.selisih !== 0);
  if (!baris.length) return { ok: true, message: "Stok sudah sama dengan Accurate.", stok: cur.stok };
  let modal = cur.modal > 0 ? cur.modal : Math.round(modalBaru ?? 0);
  if (modal <= 0) {
    // ponytail: barang baru tanpa stok → modal dari form Tambah produk di Hub (Log Aktivitas).
    const log = await prisma.activityLog.findFirst({ where: { action: "produk_accurate_tambah", entityId: { contains: cur.no } }, orderBy: { createdAt: "desc" }, select: { after: true } });
    const p = await prisma.produkAccurate.findUnique({ where: { id: Number(id) }, select: { upc: true } });
    const log2 = log ?? (p?.upc ? await prisma.activityLog.findFirst({ where: { action: "produk_accurate_tambah", entityId: { contains: p.upc } }, orderBy: { createdAt: "desc" }, select: { after: true } }) : null);
    modal = Math.round(Number((log2?.after as { modal?: number } | null)?.modal ?? 0));
  }
  if (modal <= 0 && cur.name.includes(" - ")) {
    // Ukuran lain dari model yang sama (nama sebelum " - ukuran") yang punya stok → modal rata-ratanya.
    const base = cur.name.slice(0, cur.name.lastIndexOf(" - ") + 3);
    const sib = await prisma.produkAccurate.findMany({ where: { aktif: true, id: { not: Number(id) }, name: { startsWith: base } }, select: { id: true, stok: true }, take: 30 });
    const ada = sib.find((x) => Object.values((x.stok ?? {}) as Record<string, number>).some((n) => n > 0));
    if (ada) modal = Math.round((await stokItemAccurate(ada.id).catch(() => null))?.modal ?? 0);
  }
  if (baris.some((b) => b.selisih > 0) && modal <= 0) {
    // Harga modal belum ada → stok ditahan di Hub, masuk Accurate setelah Finance isi modal (Channel → Modal Produk).
    await prisma.produkAccurate.update({ where: { id: Number(id) }, data: { stokTunda: target, tundaAt: new Date() } });
    return { ok: true, message: "Stok dicatat, menunggu harga modal dari Finance. Masuk Accurate setelah modal diisi." };
  }
  let no: string;
  try {
    no = await penyesuaianAccurate({ no: cur.no, modal, ket: `Edit stok Tirtonichub (${cur.name})`, baris });
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const baru = await stokItemAccurate(Number(id)).catch(() => null);
  if (baru) await prisma.produkAccurate.update({ where: { id: Number(id) }, data: { stok: baru.stok, stokTunda: Prisma.DbNull, tundaAt: null } });
  const { ip } = await (await import("@/server/request-meta")).clientMeta();
  await logActivity({ ...ctx, ip }, { action: "produk_accurate_stok", entity: "ProdukAccurate", entityId: String(id), before: { stok: cur.stok }, after: { stok: baru?.stok ?? null, no, modal, baris } });
  (await import("next/cache")).revalidatePath("/channel/produk/accurate");
  const beda = baru && Object.entries(target).some(([g, q]) => (baru.stok[g] ?? 0) !== q);
  return { ok: !beda, message: beda ? `Penyesuaian ${no} tersimpan, tapi stok Accurate belum sama — cek di Accurate.` : `Stok tersimpan di Accurate (${no}).`, stok: baru?.stok };
}

// Bantuan server WMS: katalog (cache singkat) + baca kode scan (barcode/SKU, EPC RFID, nama).
import { prisma } from "@/server/db";
import { buildCatalog, tokoGudang, type PosCatalogItem, type Toko } from "@/server/pos-catalog";
import { DOK, deltaDok, isEpc, nomorDok } from "@/lib/wms";
import { catatGerak, ulangGerak } from "@/server/stok-gerak";

let cache: { at: number; toko: Toko[]; items: PosCatalogItem[]; byKey: Map<string, PosCatalogItem> } | null = null;
// ponytail: katalog penuh di-cache 60 detik di memori (sapu RFID = puluhan scan beruntun).
export async function katalogWms() {
  if (cache && Date.now() - cache.at < 60_000) return cache;
  const toko = await tokoGudang();
  const { items } = await buildCatalog(null, toko);
  cache = { at: Date.now(), toko, items, byKey: new Map(items.map((i) => [i.key, i])) };
  return cache;
}
export const lupakanKatalog = () => { cache = null; };

export type BarangWms = { sku: string; nama: string; img: string | null; harga: number; stok: Record<string, number> };
const keBarang = (i: PosCatalogItem): BarangWms => ({
  sku: i.sku,
  nama: i.variant && !i.name.includes(i.variant) ? `${i.name} · ${i.variant}` : i.name,
  img: i.img,
  harga: i.price,
  stok: Object.fromEntries(i.stocks.filter((s) => s.branchId).map((s) => [s.branchId!, s.stock])),
});

export type HasilScan = { barang: BarangWms; epc?: string } | { pilihan: BarangWms[] } | { error: string; epc?: string };

/** EPC → tag terpasang; barcode/SKU → barang; selain itu cari nama (maks 20). */
export async function bacaKode(raw: string): Promise<HasilScan> {
  const code = raw.trim();
  if (!code) return { error: "Kode kosong." };
  const { items, byKey } = await katalogWms();
  if (isEpc(code)) {
    const epc = code.toUpperCase();
    const tag = await prisma.rfidTag.findUnique({ where: { epc }, select: { sku: true } });
    if (!tag) return { error: "Tag belum dipasangkan ke barang (Pasangkan Tag).", epc };
    const it = byKey.get(tag.sku.toLowerCase());
    return it ? { barang: keBarang(it), epc } : { error: `Tag milik SKU ${tag.sku} yang tidak ada di Produk Master.`, epc };
  }
  const pas = byKey.get(code.toLowerCase());
  if (pas) return { barang: keBarang(pas) };
  const kata = code.toLowerCase().split(/\s+/);
  const cocok = items.filter((i) => kata.every((w) => `${i.name} ${i.variant ?? ""} ${i.sku}`.toLowerCase().includes(w))).slice(0, 20);
  return cocok.length ? { pilihan: cocok.map(keBarang) } : { error: `"${code}" tidak ketemu di Produk Master.` };
}

export type DokInput = { jenis: string; branchId: string; pihak: string; ref: string; catatan: string; items: { sku: string; nama: string; qty: number; rusak: number }[] };

/** Simpan dokumen WMS (masuk / retur) + gerak stok. Tanpa cek role (dipanggil action yang sudah cek, atau persetujuan retur kasir). */
export async function simpanDokDb(input: DokInput, userId: string | null): Promise<{ ok: boolean; message: string; no?: string }> {
  const d = DOK[input.jenis];
  if (!d) return { ok: false, message: "Jenis dokumen tidak dikenal." };
  const items = input.items.filter((i) => i.sku.trim());
  if (!items.length) return { ok: false, message: "Belum ada barang." };
  if (items.some((i) => !Number.isInteger(i.qty) || i.qty < 1 || i.qty > 9999 || !Number.isInteger(i.rusak) || i.rusak < 0 || i.rusak > i.qty))
    return { ok: false, message: "Jumlah harus 1–9999 dan rusak tidak boleh lebih dari jumlah." };
  const { toko } = await katalogWms();
  if (!toko.some((t) => t.id === input.branchId && t.keys.length)) return { ok: false, message: "Cabang ini belum punya gudang marketplace." };
  let no = "";
  for (let coba = 0; coba < 3 && !no; coba++) {
    const n = await nomorBaruDok(d.prefix, (awal) => prisma.wmsDok.count({ where: { no: { startsWith: awal } } }));
    try {
      await prisma.wmsDok.create({ data: { no: n, jenis: input.jenis, branchId: input.branchId, pihak: input.pihak.trim() || null, ref: input.ref.trim() || null, catatan: input.catatan.trim() || null, items, userId: userId } });
      no = n;
    } catch {
      /* nomor bentrok → ulang */
    }
  }
  if (!no) return { ok: false, message: "Gagal menyimpan, coba lagi." };
  const gagal: string[] = [];
  for (const i of items) {
    const qty = deltaDok(input.jenis, i.qty, i.rusak);
    if (!qty) continue;
    const r = await catatGerak({ sku: i.sku, nama: i.nama, branchId: input.branchId, jenis: input.jenis, qty, refType: input.jenis, refId: no, userId: userId, catatan: [input.pihak, input.ref, i.rusak ? `rusak ${i.rusak}` : ""].filter(Boolean).join(" · ") || null });
    if (!r.ok) gagal.push(i.nama);
  }
  return { no, ok: !gagal.length, message: `${no} tersimpan.${gagal.length ? ` Stok ${gagal.length} barang gagal disinkron (${gagal.join(", ")}), ulangi dari Kartu Stok.` : " Stok marketplace cabang sudah disesuaikan."}` };
}

async function nomorBaruDok(prefix: string, hitung: (awal: string) => Promise<number>) {
  const awal = nomorDok(prefix, new Date(), 0).slice(0, -3);
  return nomorDok(prefix, new Date(), (await hitung(awal)) + 1);
}

// Snapshot stok Accurate + pasangan nama yang ragu disimpan di AkSetting "stok:accurate" (tanpa tabel baru).
// ponytail: 1 JSON, tulis-timpa; dua orang klik bersamaan bisa saling timpa status — pindah ke tabel kalau dipakai rutin.
export type Pasangan = { kode: string; acc: string; sku: string; hub: string; skor: number; status: "CEK" | "OK" | "SALAH" };
export type StokAccurate = { per: string; qty: Record<string, Record<string, number>>; pasangan: Pasangan[] };
export const KUNCI_STOK = "stok:accurate";
export async function bacaStokAccurate(): Promise<StokAccurate | null> {
  const r = await prisma.akSetting.findUnique({ where: { key: KUNCI_STOK } });
  return r ? (JSON.parse(r.value) as StokAccurate) : null;
}
export async function simpanStokAccurate(v: StokAccurate) {
  const value = JSON.stringify(v);
  await prisma.akSetting.upsert({ where: { key: KUNCI_STOK }, create: { key: KUNCI_STOK, value }, update: { value } });
}


// --- Terapkan opname yang disetujui (latar belakang, bisa dilanjutkan) ---
const jalan = new Set<string>();
/** Selisih opname → gerak OPNAME per SKU. Yang sudah punya gerak untuk opname ini dilewati, jadi aman dipanggil ulang
 *  (server mati / restart di tengah jalan). Satu barang error tidak menghentikan yang lain. */
export async function terapkanOpname(id: string, userId: string) {
  if (jalan.has(id)) return;
  jalan.add(id);
  try {
    const o = await prisma.opname.findUnique({ where: { id }, include: { items: true } });
    if (!o || o.status !== "DISETUJUI") return;
    const sudah = new Set((await prisma.stokGerak.findMany({ where: { refType: "OPNAME", refId: o.no }, select: { sku: true } })).map((g) => g.sku.toLowerCase()));
    for (const i of o.items.filter((x) => x.fisik !== x.sistem && (o.cakupan === "SEMUA" || x.dihitung) && !sudah.has(x.sku.toLowerCase()))) {
      try {
        await catatGerak({ sku: i.sku, nama: i.nama, branchId: o.branchId, jenis: "OPNAME", qty: i.fisik - i.sistem, refType: "OPNAME", refId: o.no, userId, catatan: `sistem ${i.sistem}, fisik ${i.fisik}` });
      } catch (e) {
        console.error("opname", o.no, i.sku, e);
      }
    }
    // Yang gagal sinkron (mis. listing Tokopedia tanpa gudang cabang, sebelum perbaikan) dicoba ulang sekali.
    for (const g of await prisma.stokGerak.findMany({ where: { refType: "OPNAME", refId: o.no, gagal: true }, select: { id: true } }))
      await ulangGerak(g.id).catch((e) => console.error("opname ulang", o.no, g.id, e));
    lupakanKatalog();
  } finally {
    jalan.delete(id);
  }
}
export const opnameJalan = (id: string) => jalan.has(id);

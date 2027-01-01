"use server";

import { prisma } from "@/server/db";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { requireMenu, requireSalahSatu } from "@/server/auth/akses";
import { setSetting } from "@/server/akuntansi";
import { cekEdc, type Edc } from "@/lib/edc";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import { rateLimit } from "@/server/rate-limit";
import { notifyBranchHeads } from "@/server/notify";
import { makeKey, putObject } from "@/server/storage";
import { deductPosStock } from "@/server/pos-stock";
import { barangAccurate, best, katalogAccurate, cocokSku, jasaDari, pakaiHargaToko, skuDari as skuItem, toProduct, type PosCatalog, type PosProduct } from "@/server/pos-catalog";
import { hargaToko, simpanHargaToko } from "@/server/pos-harga";
import { clearPosCookie, getPosBranch, notaPrefix, setPosCookie } from "@/server/pos";
import { NOTA_OFFLINE } from "@/lib/pos-offline";
import { notifyBosses, notifyRole } from "@/server/notify";
import { webAmbil, webSerahkan, websiteReady, type WebAmbil } from "@/server/marketplace/website";
import { gowaFile, sendWa } from "@/server/wa";
import { acePoints } from "@/server/ace-points";
import { midtransSiap, qrisCharge, qrisStatus } from "@/server/midtrans";
import { mintaSetuju, type ReturData } from "@/server/pos-approval";
import { ACE_RP, DISKON_BEBAS, DISKON_PILIHAN, bagiSplit, fmtQty, hitung, langkahQty, nilaiBaris, normPhone, qtySah, type BarisBayar } from "@/lib/pos-rules";
import { DEBIT_KASIR, KREDIT_KASIR, TRANSFER_KASIR } from "@/lib/rekening";

type Res = { ok: boolean; message?: string };


// ---------- Login mesin ----------

/** Login mesin kasir: password menentukan cabang (password unik per cabang). */
export async function posLogin(password: string): Promise<Res> {
  const { ip } = await clientMeta();
  if (!rateLimit(`pos:ip:${ip ?? "x"}`, 10, 300)) return { ok: false, message: "Terlalu banyak percobaan. Coba lagi 5 menit lagi." };
  const pw = password.trim();
  if (!pw) return { ok: false, message: "Isi password cabang." };
  const branches = await prisma.branch.findMany({ where: { posPasswordHash: { not: null } }, select: { id: true, posPasswordHash: true } });
  const b = branches.find((x) => verifyPassword(pw, x.posPasswordHash));
  if (!b) return { ok: false, message: "Password salah." };
  await setPosCookie(b.id, b.posPasswordHash!);
  return { ok: true };
}

export async function posLogout(): Promise<Res> {
  await clearPosCookie();
  return { ok: true };
}

/** Tirtonic Channel: simpan daftar mesin EDC cabang (AkSetting "edc:<branchId>"). Belum tersambung ke mesin. */
export async function posSimpanEdc(branchId: string, list: Edc[]): Promise<Res> {
  const ctx = await requireMenu("pos");
  const b = await prisma.branch.findUnique({ where: { id: branchId }, select: { name: true } });
  if (!b || /office/i.test(b.name)) return { ok: false, message: "Cabang tidak valid." };
  const r = cekEdc(list);
  if ("error" in r) return { ok: false, message: r.error };
  await setSetting(`edc:${branchId}`, JSON.stringify(r.list));
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "pos_edc", entity: "Branch", entityId: branchId, after: { edc: r.list } });
  return { ok: true };
}

/** Tirtonic Channel: atur password kasir cabang. Ditolak bila sama dengan password cabang lain. */
export async function setBranchPosPassword(branchId: string, password: string): Promise<Res> {
  const ctx = await requireMenu("pos");
  const pw = password.trim();
  if (pw.length < 6) return { ok: false, message: "Password kasir minimal 6 karakter." };
  const others = await prisma.branch.findMany({ where: { id: { not: branchId }, posPasswordHash: { not: null } }, select: { posPasswordHash: true } });
  if (others.some((o) => verifyPassword(pw, o.posPasswordHash))) return { ok: false, message: "Password ini sudah dipakai cabang lain — harus beda." };
  const target = await prisma.branch.findUnique({ where: { id: branchId }, select: { name: true } });
  if (!target || /office/i.test(target.name)) return { ok: false, message: "Cabang Office tidak memakai kasir." };
  await prisma.branch.update({ where: { id: branchId }, data: { posPasswordHash: hashPassword(pw) } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "pos_password", entity: "Branch", entityId: branchId });
  return { ok: true };
}

/** Tirtonic Channel: matikan kasir cabang (hapus password → semua mesin cabang itu keluar). */
export async function clearBranchPosPassword(branchId: string): Promise<Res> {
  const ctx = await requireMenu("pos");
  await prisma.branch.update({ where: { id: branchId }, data: { posPasswordHash: null } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "pos_password_clear", entity: "Branch", entityId: branchId });
  return { ok: true };
}

// ---------- Produk ----------

export type { PosProduct, PosCatalog, PosCatalogItem } from "@/server/pos-catalog";

async function requireBranch() {
  const b = await getPosBranch();
  if (!b) throw new Error("Mesin kasir belum login.");
  return b;
}

/** Scan / ketik SKU → produk (cocok persis, abaikan huruf besar-kecil). */
export async function posLookup(code: string): Promise<PosProduct | null> {
  await requireBranch();
  const c = code.trim();
  if (!c) return null;
  const jasa = jasaDari(c);
  if (jasa) return jasa;
  const acc = (await barangAccurate([c])).get(c.toLowerCase()); // kasir hanya Produk Accurate
  return acc ? { sku: acc.sku, name: acc.name, price: acc.price, stock: acc.stock, sumber: acc.sumber } : null;
}

/** Kasir isi harga barang yang belum berharga → disimpan ke harga toko (Accurate) Produk Master. Harga yang sudah ada tidak bisa diubah dari kasir. */
export async function posIsiHarga(cashierId: string, sku: string, price: number): Promise<Res> {
  const b = await requireBranch();
  const u = await pengguna(b.id, cashierId);
  if (!u) return { ok: false, message: "Kasir tidak dikenal." };
  const p = Math.round(Number(price) || 0);
  if (p < 1000 || p > 100_000_000) return { ok: false, message: "Harga tidak valid." };
  const cur = (await hargaResmi([sku])).get(sku.trim().toLowerCase());
  if (!cur) return { ok: false, message: "SKU tidak ada di Produk Master." };
  if (int(cur.price) > 0) return { ok: false, message: `Harga sudah ada: ${rpx(int(cur.price))}.` };
  const toko = await hargaToko();
  const harga = { ...(toko?.harga ?? {}), [cur.sku.toLowerCase()]: p };
  await simpanHargaToko({ per: new Date().toISOString(), oleh: u.id, n: Object.keys(harga).length, harga });
  const { ip } = await clientMeta();
  const role = u.roles[0]?.role.code;
  if (role) await logActivity({ userId: u.id, activeRole: role, ip }, { action: "pos_harga_isi", entity: "AkSetting", entityId: "pos:harga", after: { sku: cur.sku, name: cur.name, price: p, dari: "kasir", cabang: b.name } }).catch(() => null);
  return { ok: true };
}

/** Stiker RFID → SKU barangnya (tag yang belum dipasangkan tidak ada di hasil). */
export async function posTags(epcs: string[]): Promise<{ epc: string; sku: string }[]> {
  await requireBranch();
  const list = [...new Set(epcs.map((e) => e.trim().toUpperCase()).filter((e) => /^[0-9A-F]{24,32}$/.test(e)))].slice(0, 200);
  return list.length ? prisma.rfidTag.findMany({ where: { epc: { in: list } }, select: { epc: true, sku: true } }) : [];
}

export async function posCatalog(): Promise<PosCatalog> {
  return katalogAccurate((await requireBranch()).id);
}

/** Tirtonic Channel: gudang marketplace milik cabang (dasar stok cabang di kasir). */
export async function setBranchWarehouses(branchId: string, keys: string[]): Promise<Res> {
  const ctx = await requireMenu("pos");
  const clean = [...new Set(keys.filter((k) => /^(SHOPEE|TOKOPEDIA):/.test(k)))].slice(0, 50);
  await prisma.branch.update({ where: { id: branchId }, data: { warehouseIds: clean } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "pos_warehouses", entity: "Branch", entityId: branchId, after: { warehouseIds: clean } });
  return { ok: true };
}

// ---------- Simpan transaksi ----------
// Harga, promo, diskon & total dihitung ulang di server dari Produk Master — angka dari layar kasir tidak dipercaya.

export type PosCartInput = {
  cashierId: string;
  items: { sku: string; qty: number; fromBranchId?: string | null; epcs?: string[]; note?: string }[]; // fromBranchId = stok diambil dari cabang ini; epcs = stiker RFID yang di-scan
  discountPct: number;
  discountReason: string;
  approvalId?: string | null; // wajib bila diskon > DISKON_BEBAS atau harga khusus
  discountRp?: number; // harga khusus: potongan Rp (total sebelum − harga jadi), selalu wajib "setuju" Owner
  poin?: number; // Ace Points dipakai sebagai potongan (dipotong di tirtonic.com saat simpan)
};
export type PosSaleInput = PosCartInput & {
  salesId: string;
  customer: string;
  phone: string;
  method: string; // Tunai | Debit BCA/BRI/Mandiri | Kredit BCA/BRI/Mandiri (EDC) | Transfer BCA/BRI/Mandiri (rekening Yupie) | QRIS | Split
  paid: number; // uang tunai diterima (Tunai)
  splits?: BarisBayar[]; // Split: baris pembayaran (metode + nominal; QRIS + qrisId). Tunai boleh lebih → kembalian.
  qrisId?: string | null;
  clientId?: string; // id transaksi dari perangkat: dikirim ulang (offline / koneksi putus) → nota tidak dobel
  offline?: { notaNo: string; soldAt: string }; // transaksi saat server mati: nomor & waktu dari perangkat
};
export type PosSaleResult = Res & { notaNo?: string; soldAt?: string; total?: number; change?: number; points?: number; lines?: { sku: string; name: string; qty: number; price: number }[]; sub?: number; promo?: number; discount?: number; poinRp?: number };

const MANUAL = ["Tunai", ...DEBIT_KASIR, ...KREDIT_KASIR, ...TRANSFER_KASIR, "Website"]; // Website = bayar lewat Midtrans tirtonic.com → rekening WEBSITE // EDC & transfer wajib pilih bank/rekening
const int = (v: number) => Math.max(0, Math.round(Number(v)) || 0);
const rpx = (n: number) => "Rp" + n.toLocaleString("id-ID");
const awalHariWib = () => new Date(`${new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)}T00:00:00+07:00`);

// Order Specialist (Office) boleh bikin nota di POS cabang mana pun.
async function pengguna(branchId: string, id: string) {
  return prisma.user.findFirst({ where: { id, isActive: true, OR: [{ branchId }, { roles: { some: { role: { code: "ORDER_SPECIALIST" } } } }] }, select: { id: true, fullName: true, nickname: true, roles: { select: { role: { select: { code: true } } } } } });
}

/** Harga resmi per SKU (Produk Master; urutan Tirtonic.com → Tokopedia → Shopee). */
async function hargaResmi(skus: string[]) {
  const list = [...new Set(skus.map((s) => s.trim()).filter(Boolean))];
  if (!list.length) return new Map<string, PosProduct>();
  // Produk Accurate dulu (sama dengan katalog kasir); listing marketplace hanya cadangan SKU lama (retur/promo nota lama).
  const m = new Map<string, PosProduct>();
  for (const [k, a] of await barangAccurate(list)) m.set(k, { sku: a.sku, name: a.name, price: a.price, stock: a.stock, sumber: a.sumber });
  for (const c of list) { const j = jasaDari(c); if (j) m.set(j.sku.toLowerCase(), j); }
  const sisa = list.filter((c) => !m.has(c.toLowerCase()));
  if (!sisa.length) return m;
  const items = await prisma.marketplaceItem.findMany({ where: { deletedAt: null, OR: sisa.flatMap(cocokSku) } });
  const g = new Map<string, typeof items>();
  for (const it of items) {
    const k = skuItem(it).toLowerCase();
    (g.get(k) ?? g.set(k, []).get(k)!).push(it);
  }
  const toko = (await hargaToko())?.harga;
  for (const [k, v] of g) if (!m.has(k)) m.set(k, pakaiHargaToko(toProduct(best(v)), toko));
  return m;
}

/** Keranjang → baris berharga resmi + total. Dipakai simpan nota & buat QRIS (nominal QRIS = total server). */
async function hitungKeranjang(branchId: string, input: PosCartInput) {
  const raw = input.items.filter((i) => i.sku?.trim());
  if (!raw.length) return { error: "Keranjang kosong." };
  const harga = await hargaResmi(raw.map((i) => i.sku));
  const lines = [];
  for (const i of raw) {
    const p = harga.get(i.sku.trim().toLowerCase());
    if (!p) return { error: `SKU ${i.sku} tidak ada di Produk Master.` };
    if (!qtySah(p.name, i.qty)) return { error: `${p.name}: jumlah tidak valid${langkahQty(p.name) < 1 ? " (kelipatan 0,5)" : ""}.` };
    if (int(p.price) <= 0) return { error: `${p.name}: harga belum ada di Accurate, belum bisa dijual.` };
    lines.push({ ...i, sku: p.sku, name: p.name, price: int(p.price), qty: i.qty });
  }
  const pct = int(input.discountPct);
  if (pct && !DISKON_PILIHAN.includes(pct)) return { error: "Pilihan diskon tidak valid." };
  if (pct && !input.discountReason?.trim()) return { error: "Isi alasan diskon." };
  const rp = pct ? 0 : int(input.discountRp ?? 0);
  if (rp && !input.discountReason?.trim()) return { error: "Isi alasan harga khusus." };
  if (pct > DISKON_BEBAS || rp) {
    const a = input.approvalId ? await prisma.posApproval.findUnique({ where: { id: input.approvalId } }) : null;
    const d = a?.data as { pct?: number; rp?: number } | undefined;
    const ok = a && a.kind === "DISKON" && a.branchId === branchId && a.status === "SETUJU" && (rp ? (d?.rp ?? 0) >= rp : (d?.pct ?? 0) >= pct);
    if (!ok) return { error: rp ? "Harga khusus belum disetujui Owner." : `Diskon ${pct}% belum disetujui Owner.` };
  }
  const promos = await prisma.posPromo.findMany({ where: { aktif: true } });
  const h = hitung(lines, promos, pct, rp);
  const poin = Math.min(int(input.poin ?? 0), Math.floor(h.total / ACE_RP));
  return { lines, pct, rp, ...h, poin, poinRp: poin * ACE_RP, total: h.total - poin * ACE_RP };
}

/** Simpan penjualan kasir → masuk alur penjualan offline biasa (ACC Kepala Cabang → Finance). */
export async function posSave(input: PosSaleInput): Promise<PosSaleResult> {
  const branch = await requireBranch();
  const clientId = /^[\w-]{8,64}$/.test(input.clientId ?? "") ? input.clientId! : null;
  if (clientId) {
    // sudah pernah tersimpan (respons sebelumnya hilang di jalan) → kembalikan nota yang ada
    const ada = await prisma.pushLog.findFirst({ where: { key: { startsWith: `pos:${clientId}:` } } });
    if (ada) {
      const r = await prisma.salesReport.findFirst({ where: { branchId: branch.id, notaNo: ada.key.split(":")[2] }, select: { notaNo: true, soldAt: true, total: true, subtotal: true } });
      if (r) return { ok: true, notaNo: r.notaNo!, soldAt: r.soldAt.toISOString(), total: r.total, change: 0, points: 0, lines: [], sub: r.subtotal };
    }
  }
  const off = input.offline;
  if (off) {
    if (!NOTA_OFFLINE.test(off.notaNo) || !off.notaNo.startsWith(`${notaPrefix(branch.name)}-`)) return { ok: false, message: "Nomor nota offline tidak valid." };
    input = { ...input, poin: 0 };
  }
  const cashier = await pengguna(branch.id, input.cashierId);
  const sales = input.salesId === input.cashierId ? cashier : await pengguna(branch.id, input.salesId);
  if (!cashier) return { ok: false, message: "Pengguna kasir tidak valid — pilih ulang pengguna." };
  if (!sales) return { ok: false, message: "Pilih sales yang melayani." };
  const phone = normPhone(input.phone ?? "");
  if (!phone) return { ok: false, message: "Nomor WA pelanggan wajib — untuk poin member." };

  const k = await hitungKeranjang(branch.id, input);
  if ("error" in k) return { ok: false, message: k.error };
  const { total } = k;

  // Pembayaran: payments menyimpan nominal BERSIH (tanpa kembalian).
  let payments: { method: string; amount: number; ref?: string }[];
  let change = 0;
  if (input.method === "Tunai") {
    const paid = int(input.paid);
    // offline: uang sudah diterima dengan harga di perangkat; harga resmi berubah sejak itu → tetap dicatat
    if (paid < total && !off) return { ok: false, message: "Uang diterima kurang dari total." };
    payments = [{ method: "Tunai", amount: total }];
    change = Math.max(0, paid - total);
  } else if (input.method === "Split") {
    const b = bagiSplit(input.splits ?? [], total, [...MANUAL.filter((m) => m !== "Tunai"), "QRIS"]);
    if ("error" in b) return { ok: false, message: b.error };
    for (const p of b.payments.filter((x) => x.method === "QRIS")) {
      const q = p.ref ? await prisma.posQris.findUnique({ where: { id: p.ref } }) : null;
      if (!q || q.branchId !== branch.id || q.notaNo) return { ok: false, message: "Tagihan QRIS tidak valid." };
      if (q.status !== "PAID") return { ok: false, message: "QRIS belum lunas." };
      if (q.amount !== p.amount) return { ok: false, message: "Nominal QRIS beda dengan baris pembayaran — buat QRIS ulang." };
    }
    ({ payments, change } = b);
  } else if (input.method === "QRIS") {
    const q = input.qrisId ? await prisma.posQris.findUnique({ where: { id: input.qrisId } }) : null;
    if (!q || q.branchId !== branch.id || q.notaNo) return { ok: false, message: "Tagihan QRIS tidak valid." };
    if (q.status !== "PAID") return { ok: false, message: "QRIS belum lunas." };
    if (q.amount !== total) return { ok: false, message: "Nominal QRIS beda dengan total — buat QRIS ulang." };
    payments = [{ method: "QRIS", amount: total, ref: q.id }];
  } else if (MANUAL.includes(input.method)) {
    payments = [{ method: input.method, amount: total }];
  } else return { ok: false, message: "Metode bayar tidak valid." };

  // ponytail: nomor nota = hitung nota POS cabang + 1; dua mesin simpan di detik yang sama bisa
  // dapat nomor kembar. Pakai sequence DB bila cabang punya >1 mesin aktif.
  const count = off ? 0 : await prisma.salesReport.count({ where: { branchId: branch.id, photoKey: "" } });
  const notaNo = off ? off.notaNo : `${notaPrefix(branch.name)}-${String(count + 1).padStart(4, "0")}`;
  const t0 = off ? Date.parse(off.soldAt) : NaN;
  const soldAt = off && t0 > Date.now() - 14 * 86400_000 && t0 <= Date.now() ? new Date(t0) : new Date();
  if (off && (await prisma.salesReport.findFirst({ where: { branchId: branch.id, notaNo }, select: { id: true } }))) return { ok: true, notaNo, soldAt: soldAt.toISOString(), total, change: 0, points: 0, lines: [], sub: k.sub };

  // Ace Points dipotong dulu di tirtonic.com (saldo resmi); nota gagal tersimpan → poin dikembalikan.
  let tukarId: string | null = null;
  if (k.poin) {
    try {
      tukarId = (await (await import("@/server/marketplace/website")).tukarPoinWeb(phone, k.poin, `Nota ${notaNo} · ${branch.name}`, `POS ${branch.name}`)).id;
    } catch (e) {
      return { ok: false, message: `Poin gagal dipakai: ${e instanceof Error ? e.message.replace(/^Tirtonic\.com: /, "") : e}` };
    }
  }
  const gagal = async (message: string): Promise<PosSaleResult> => {
    if (tukarId) await (await import("@/server/marketplace/website")).batalTukarWeb(tukarId).catch(() => null);
    return { ok: false, message };
  };

  // Persetujuan diskon & QRIS hanya boleh dipakai 1 nota.
  if ((k.pct > DISKON_BEBAS || k.rp) && !(await prisma.posApproval.updateMany({ where: { id: input.approvalId!, status: "SETUJU" }, data: { status: "DIPAKAI" } })).count)
    return gagal("Persetujuan diskon sudah terpakai.");
  for (const p of payments)
    if (p.method === "QRIS" && !(await prisma.posQris.updateMany({ where: { id: p.ref!, notaNo: null }, data: { notaNo } })).count)
      return gagal("QRIS ini sudah dipakai nota lain.");

  const branchNames = new Map((await prisma.branch.findMany({ select: { id: true, name: true } })).map((b) => [b.id, b.name]));
  const items = k.lines.map((i) => {
    const from = i.fromBranchId && branchNames.get(i.fromBranchId);
    const epcs = (i.epcs ?? []).map((e) => String(e).trim().toUpperCase()).filter(Boolean).slice(0, 200);
    const ket = i.note?.trim().slice(0, 200) || null; // keterangan per barang dari kasir
    return { name: `${i.name.trim()} (${i.sku})`.slice(0, 200), sku: i.sku, qty: i.qty, price: i.price, total: nilaiBaris(i.price, i.qty), note: [ket, from ? `Stok dari ${from}` : ""].filter(Boolean).join(" · ") || null, ...(ket ? { ket } : {}), ...(epcs.length ? { epcs } : {}) };
  });
  const potong = k.promo + k.diskon + k.poinRp;
  const discountNote = [
    k.promo ? `Promo ${k.promoLabel.join(", ")} −${rpx(k.promo)}` : "",
    k.pct ? `Diskon ${k.pct}% · ${input.discountReason.trim().slice(0, 80)}${k.pct > DISKON_BEBAS ? " · disetujui Owner" : ""}` : "",
    k.rp ? `Harga khusus −${rpx(k.diskon)} · ${input.discountReason.trim().slice(0, 80)} · disetujui Owner` : "",
    k.poin ? `Ace Points ${k.poin} poin −${rpx(k.poinRp)}` : "",
    off ? "Transaksi offline (server tidak terhubung)" : "",
  ].filter(Boolean).join(" · ") || null;

  const rep = await prisma.salesReport.create({
    data: {
      notaNo,
      soldAt,
      customer: input.customer?.trim().slice(0, 120) || null,
      phone,
      salesman: sales.fullName,
      salesUserId: sales.id,
      employee: cashier.fullName,
      items,
      subtotal: k.sub,
      total,
      grandTotal: total,
      payments,
      discountNote,
      channel: "offline",
      branchId: branch.id,
      branchName: branch.name,
      photoKey: "", // ponytail: "" = dari /pos (tanpa foto nota)
      createdById: cashier.id,
      // Semua cabang: nota /pos langsung final tanpa ACC (18 Des 2026) dan langsung dijurnal.
      branchApprovedAt: soldAt, branchApprovedById: cashier.id, approvedAt: soldAt, approvedById: cashier.id,
    },
  }).catch(async (e) => {
    await gagal("");
    throw e;
  });

  if (clientId) await prisma.pushLog.create({ data: { key: `pos:${clientId}:${notaNo}` } }).catch(() => null);
  const { ip } = await clientMeta();
  const role = cashier.roles[0]?.role.code;
  // Potong stok gudang marketplace di belakang (kasir tak menunggu API Tokopedia/Shopee).
  const stockLines = k.lines
    .filter((i) => i.fromBranchId && branchNames.has(i.fromBranchId))
    .map((i) => ({ sku: i.sku, qty: i.qty, fromBranchId: i.fromBranchId! }));
  if (stockLines.length) void deductPosStock(stockLines, { notaNo, userId: cashier.id, role }).catch(() => {});
  // Stiker RFID barang yang terjual dilepas, supaya tidak terhitung stok lagi (ditulis lagi saat retur disetujui).
  let tagLepas = 0;
  for (const i of items) if (i.epcs?.length) tagLepas += (await prisma.rfidTag.deleteMany({ where: { epc: { in: i.epcs }, sku: { equals: i.sku, mode: "insensitive" } } })).count;
  if (role) await logActivity({ userId: cashier.id, activeRole: role, ip }, { action: "pos_sale", entity: "SalesReport", entityId: rep.id, after: { notaNo, total, potong, discountNote, payments, ...(tagLepas ? { tagLepas } : {}) } });
  const member = await acePoints(phone).catch(() => null);
  const rate = member && "tierLabel" in member ? member.rpPerAce : 0;
  const points = rate ? Math.floor(total / rate) : 0;
  // Nota PDF ke WA pelanggan dari nomor Customer Care (akun GOWA berlabel "Customer Care" di GOWA_INBOX).
  // Gagal / akun tak ada → teks lewat n8n Customer Care (sendWa). Jalan di belakang, kasir tidak menunggu.
  const kirimTeks = () => {
    const riwayat = `https://www.tirtonic.com/riwayat/${phone.replace(/\D/g, "").replace(/^0/, "62")}`;
    void sendWa(
      phone,
      [
        `*TIRTONIC ${branch.name.replace(/^Tirtonic\s+/i, "").toUpperCase()}*`,
        `Nota ${notaNo} · ${soldAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "short", timeStyle: "short" })}`,
        `Kasir: ${cashier.fullName}`,
        "",
        ...items.map((i) => `${fmtQty(i.qty)} × ${i.name}\n   ${rpx(i.total)}`),
        "",
        potong ? `Potongan −${rpx(potong)}` : "",
        `*Total ${rpx(total)}*`,
        ...payments.map((p) => `${p.method} ${rpx(p.amount)}`),
        change ? `Kembali ${rpx(change)}` : "",
        points ? `+${points} Ace Points (cair setelah nota diverifikasi)` : "",
        "",
        `Riwayat belanja & poin: ${riwayat}`,
        "Tukar/retur maks. 7 hari dengan nota ini, barang belum dipakai & label utuh.",
        "Terima kasih sudah belanja di Tirtonic!",
      ].filter((x, i, a) => x !== "" || (a[i - 1] !== "" && i > 0)).join("\n"),
    ).catch(() => false);
  };
  void (async () => {
    const cs = (await import("@/server/gowa-inbox")).gowaAkun().find((a) => /customer\s*care/i.test(a.label));
    const { buatStrukPdf } = await import("@/server/struk-pdf");
    const pdf = await buatStrukPdf({
      notaNo, soldAt, cabang: branch.name, alamat: branch.address, kasir: cashier.fullName, phone,
      lines: k.lines.map((l) => ({ name: l.name, qty: l.qty, price: l.price, note: l.note?.trim() || null })), sub: k.sub, potong, total, pays: payments, change, points,
    });
    const caption = `Nota ${notaNo} - Total ${rpx(total)}\nTerima kasih sudah belanja di Tirtonic!`;
    const buf = pdf.slice().buffer as ArrayBuffer;
    // Customer Care (sambung ulang + coba lagi di gowaFile) → gagal: lewat WA Tirtonichub → gagal: teks n8n
    const ok = (cs ? await gowaFile(phone, caption, buf, `Nota-${notaNo}.pdf`, "application/pdf", { base: cs.base, auth: cs.auth }) : null) || (await gowaFile(phone, caption, buf, `Nota-${notaNo}.pdf`));
    if (!ok) {
      console.error("[pos] nota WA gagal lewat GOWA", notaNo);
      kirimTeks();
    }
  })().catch((e) => (console.error("[pos] nota pdf", e), kirimTeks()));
  // Langsung masuk jurnal (posting aman diulang; malam tetap diposting ulang). Belum ada neraca awal → diam.
  void import("@/server/akuntansi-otomatis")
    .then(({ posting }) => {
      const awal = new Date(soldAt.getTime() - 86_400_000);
      return posting({ dari: awal, sampai: new Date(), sumber: ["JUAL"], cabang: branch.name.replace(/^Tirtonic\s+(Cabang\s+)?/i, "").trim(), userId: cashier.id });
    })
    .catch((e) => console.error("[pos] jurnal langsung", e));
  return { ok: true, notaNo, soldAt: soldAt.toISOString(), total, change, points, lines: k.lines.map((l) => ({ sku: l.sku, name: l.name, qty: l.qty, price: l.price, note: l.note?.trim() || null })), sub: k.sub, promo: k.promo, discount: k.diskon, poinRp: k.poinRp };
}

// ---------- Info kasir ----------

/** Header kasir (penjualan saya hari ini) + terlaris cabang hari ini + promo aktif. */
export async function posInfo(userId: string) {
  const branch = await requireBranch();
  const today = await prisma.salesReport.findMany({ where: { branchId: branch.id, photoKey: "", soldAt: { gte: awalHariWib() } }, select: { salesUserId: true, total: true, items: true } });
  const mine = today.filter((r) => r.salesUserId === userId);
  const qty = new Map<string, number>();
  for (const r of today) for (const i of r.items as { sku?: string; name: string; qty: number }[]) {
    const sku = i.sku ?? i.name.match(/\(([^()]+)\)$/)?.[1];
    if (sku) qty.set(sku, (qty.get(sku) ?? 0) + i.qty);
  }
  const promos = await prisma.posPromo.findMany({ where: { aktif: true }, select: { sku: true, nama: true, beli: true, pct: true } });
  return { saya: { total: mine.reduce((n, r) => n + r.total, 0), trx: mine.length }, terlaris: [...qty].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([s]) => s), promos, qris: midtransSiap() };
}

/** Member dari nomor WA: nama terakhir, tier & Ace Points (nota offline yang sudah final). */
export async function posMember(phoneRaw: string) {
  await requireBranch();
  const phone = normPhone(phoneRaw);
  if (!phone) return null;
  const [p, last] = await Promise.all([
    acePoints(phone),
    prisma.salesReport.findFirst({ where: { phone, customer: { not: null } }, orderBy: { soldAt: "desc" }, select: { customer: true } }),
  ]);
  if (!("tierLabel" in p)) return null;
  // Saldo resmi dari tirtonic.com (termasuk poin online, referral, dan yang sudah ditukar); gagal → hitungan Hub.
  const web = await (await import("@/server/marketplace/website")).poinWeb(phone).catch(() => null);
  return { name: last?.customer ?? null, tier: String(p.tierLabel), balance: web ? Number(web.balance) : Number(p.balance ?? 0), rpPerAce: Number(p.rpPerAce ?? 0), count: Number(p.count ?? 0) };
}

// ---------- Persetujuan (diskon > 5% ke Owner, retur ke Stockroom) ----------

export async function posMintaDiskon(input: PosCartInput): Promise<Res & { id?: string }> {
  const branch = await requireBranch();
  const u = await pengguna(branch.id, input.cashierId);
  if (!u) return { ok: false, message: "Pengguna kasir tidak valid." };
  const pct = int(input.discountPct);
  const rp = pct ? 0 : int(input.discountRp ?? 0);
  if (!rp && (pct <= DISKON_BEBAS || !DISKON_PILIHAN.includes(pct))) return { ok: false, message: "Diskon ini tidak perlu persetujuan." };
  const k = await hitungKeranjang(branch.id, { ...input, discountPct: 0, discountRp: 0 });
  if ("error" in k) return { ok: false, message: k.error };
  if (rp) {
    if (!input.discountReason?.trim()) return { ok: false, message: "Isi alasan harga khusus." };
    if (rp >= k.total) return { ok: false, message: "Harga khusus harus lebih dari Rp 0." };
    const r = await mintaSetuju("DISKON", branch.id, u.id, { pct: 0, rp, reason: input.discountReason, subtotal: k.total }, [
      `🔒 Harga khusus kasir ${branch.name}`,
      `Kasir: ${u.nickname || u.fullName}`,
      `Total ${rpx(k.total)} → *${rpx(k.total - rp)}* (potong ${rpx(rp)})`,
      `Alasan: ${input.discountReason}`,
      ...k.lines.map((l) => `• ${fmtQty(l.qty)} × ${l.name} ${rpx(nilaiBaris(l.price, l.qty))}`),
    ].join("\n"));
    if ("error" in r) return { ok: false, message: r.error };
    return { ok: true, id: r.id, message: r.terkirim ? "WA terkirim ke Owner. Menunggu balasan…" : "WA gagal terkirim — minta Owner setujui dari Tirtonichub (menu Kontrol Kasir)." };
  }
  const r = await mintaSetuju("DISKON", branch.id, u.id, { pct, reason: input.discountReason, subtotal: k.total }, [
    `🔒 Diskon ${pct}% kasir ${branch.name}`,
    `Kasir: ${u.nickname || u.fullName}`,
    `Belanja: ${rpx(k.total)} → potong ${rpx(Math.round((k.total * pct) / 100))}`,
    `Alasan: ${input.discountReason}`,
    ...k.lines.map((l) => `• ${fmtQty(l.qty)} × ${l.name}`),
  ].join("\n"));
  if ("error" in r) return { ok: false, message: r.error };
  return { ok: true, id: r.id, message: r.terkirim ? "WA terkirim ke Owner. Menunggu balasan…" : "WA gagal terkirim — minta Owner setujui dari Tirtonichub (menu Kontrol Kasir)." };
}

export async function posCekSetuju(id: string): Promise<string> {
  const branch = await requireBranch();
  const a = await prisma.posApproval.findUnique({ where: { id }, select: { branchId: true, status: true, createdAt: true } });
  if (!a || a.branchId !== branch.id) return "TIDAK_ADA";
  if (a.status === "MENUNGGU" && a.createdAt < new Date(Date.now() - 30 * 60_000)) return "KEDALUWARSA";
  return a.status;
}

type NotaItem = { name: string; sku?: string; qty: number; price: number; epcs?: string[] };
const skuDari = (i: NotaItem) => i.sku ?? i.name.match(/\(([^()]+)\)$/)?.[1] ?? "";

/** Nota cabang ini (cetak ulang / retur). */
export async function posNota(notaNo: string) {
  const branch = await requireBranch();
  const r = await prisma.salesReport.findFirst({ where: { branchId: branch.id, notaNo: notaNo.trim().toUpperCase() } });
  if (!r) return notaOnlineCabang(notaNo.trim().toUpperCase(), branch.id);
  return {
    notaNo: r.notaNo!, soldAt: r.soldAt.toISOString(), customer: r.customer, phone: r.phone, salesman: r.salesman, employee: r.employee,
    sub: r.subtotal, total: r.total, discountNote: r.discountNote, payments: r.payments as { method: string; amount: number }[],
    lines: (r.items as NotaItem[]).map((i) => ({ sku: skuDari(i), name: i.name.replace(/\s*\([^()]+\)$/, ""), qty: i.qty, price: i.price, epcs: i.epcs ?? [] })),
  };
}

/** Nota pesanan online (website/marketplace) untuk retur/tukar: hanya barang yang disiapkan cabang ini (cabang pesanan / reply foto di grup).
 *  SKU: dari pesanan → gerak stok pesanan → nama persis di Produk Accurate. Tidak ketemu = SKU kosong (tidak bisa discan). */
async function notaOnlineCabang(notaNo: string, branchId: string) {
  const [r, o] = await Promise.all([
    prisma.salesReport.findFirst({ where: { channel: "online", notaNo } }),
    prisma.marketplaceOrder.findFirst({ where: { orderSn: notaNo }, select: { platform: true, branchId: true, items: true } }),
  ]);
  if (!r || !o) return null;
  const { bacaPisah, cabangBarang, skuBarang } = await import("@/server/marketplace/nota-online");
  const pisah = await bacaPisah(o.platform, notaNo);
  const asal = (o.items as { name?: string; sku?: string | null }[] | null) ?? [];
  const items = (r.items as NotaItem[]).filter((i) => (cabangBarang(pisah, i.name)?.b ?? o.branchId) === branchId);
  if (!items.length) return null;
  const sku = await skuBarang(o.platform, notaNo, asal, items.map((i) => i.name));
  const lines = items.map((i) => ({ sku: sku(i.name), name: i.name, qty: i.qty, price: i.price, epcs: [] as string[] }));
  const sub = lines.reduce((n, l) => n + l.price * l.qty, 0);
  return {
    notaNo, soldAt: r.soldAt.toISOString(), customer: r.customer, phone: r.phone, salesman: r.salesman, employee: r.employee,
    sub, total: r.subtotal ? Math.round((r.total * sub) / r.subtotal) : sub, discountNote: r.discountNote, payments: r.payments as { method: string; amount: number }[],
    lines,
  };
}

/** Riwayat transaksi kasir cabang ini: per tanggal (WIB, "YYYY-MM-DD") atau cari no. nota / nama / no. WA (semua tanggal). Maks 200. */
export async function posNotaTerakhir(f: { tanggal?: string; q?: string } = {}) {
  const branch = await requireBranch();
  const q = f.q?.trim();
  const hari = /^\d{4}-\d{2}-\d{2}$/.test(f.tanggal ?? "") ? new Date(`${f.tanggal}T00:00:00+07:00`) : null;
  const digit = q?.replace(/\D/g, "") ?? "";
  return prisma.salesReport.findMany({
    where: {
      branchId: branch.id,
      photoKey: "",
      ...(q
        ? { OR: [{ notaNo: { contains: q, mode: "insensitive" } }, { customer: { contains: q, mode: "insensitive" } }, ...(digit.length >= 4 ? [{ phone: { contains: digit.replace(/^0/, "") } }] : [])] }
        : hari ? { soldAt: { gte: hari, lt: new Date(hari.getTime() + 86_400_000) } } : {}),
    },
    orderBy: { soldAt: "desc" },
    take: q || hari ? 200 : 15,
    select: { notaNo: true, total: true, soldAt: true, customer: true, phone: true, employee: true, payments: true },
  });
}

/** Retur: kasir scan barang (RFID/barcode) dari nota → WA ke Stockroom. Disetujui → stok & stiker kembali. */
export async function posMintaRetur(input: { cashierId: string; notaNo: string; lines: { sku: string; qty: number; epcs: string[] }[]; alasan: string; method: string }): Promise<Res & { id?: string }> {
  const branch = await requireBranch();
  const u = await pengguna(branch.id, input.cashierId);
  if (!u) return { ok: false, message: "Pengguna kasir tidak valid." };
  if (!input.alasan.trim()) return { ok: false, message: "Isi alasan retur." };
  if (!MANUAL.includes(input.method) || input.method.startsWith("Kredit ") || input.method === "Website") return { ok: false, message: "Pilih cara refund." }; // refund kartu kredit tidak lewat kasir (void EDC bank)
  const nota = await posNota(input.notaNo);
  if (!nota) return { ok: false, message: "Nota tidak ditemukan di cabang ini." };
  // Qty yang sudah pernah diretur dari nota ini (disetujui / menunggu) ikut dihitung.
  const lalu = await prisma.posApproval.findMany({ where: { kind: "RETUR", branchId: branch.id, status: { in: ["MENUNGGU", "SETUJU"] }, data: { path: ["notaNo"], equals: nota.notaNo } } });
  const sudah = new Map<string, number>();
  for (const a of lalu) for (const l of (a.data as ReturData).lines) sudah.set(l.sku.toLowerCase(), (sudah.get(l.sku.toLowerCase()) ?? 0) + l.qty);
  const faktor = nota.sub ? nota.total / nota.sub : 1; // refund ikut potongan nota
  const lines: ReturData["lines"] = [];
  for (const l of input.lines.filter((x) => x.qty > 0)) {
    const n = nota.lines.find((x) => x.sku.toLowerCase() === l.sku.toLowerCase());
    if (!n) return { ok: false, message: `${l.sku} tidak ada di nota ${nota.notaNo}.` };
    const qty = langkahQty(n.name) < 1 ? Math.round(l.qty * 2) / 2 : Math.round(l.qty);
    if (!qtySah(n.name, qty)) return { ok: false, message: `${n.name}: jumlah retur tidak valid.` };
    if (qty + (sudah.get(n.sku.toLowerCase()) ?? 0) > n.qty) return { ok: false, message: `${n.name}: retur melebihi jumlah di nota.` };
    lines.push({ sku: n.sku, name: n.name, price: Math.round(n.price * faktor), qty, epcs: [...new Set(l.epcs.map((e) => e.trim().toUpperCase()).filter(Boolean))].slice(0, Math.ceil(qty)) });
  }
  if (!lines.length) return { ok: false, message: "Belum ada barang retur." };
  const refund = lines.reduce((n, l) => n + nilaiBaris(l.price, l.qty), 0);
  const r = await mintaSetuju("RETUR", branch.id, u.id, { notaNo: nota.notaNo, lines, alasan: input.alasan.trim().slice(0, 200), refund, method: input.method }, [
    `↩️ Retur kasir ${branch.name}`,
    `Nota ${nota.notaNo} · kasir ${u.nickname || u.fullName}`,
    ...lines.map((l) => `• ${fmtQty(l.qty)} × ${l.name}${l.epcs.length ? ` (RFID ${l.epcs.length})` : ""}`),
    `Alasan: ${input.alasan.trim()}`,
    `Refund ${input.method}: ${rpx(refund)}`,
  ].join("\n"));
  if ("error" in r) return { ok: false, message: r.error };
  return { ok: true, id: r.id, message: r.terkirim ? "WA terkirim ke Stockroom. Menunggu balasan…" : "WA gagal terkirim — minta Stockroom setujui dari Tirtonichub (menu Kontrol Kasir)." };
}

// ---------- QRIS dinamis (Midtrans) ----------

/** nominal = Split: QRIS sebesar baris itu (≤ total); kosong = seluruh total. */
export async function posQris(input: PosCartInput, nominal?: number): Promise<Res & { id?: string; qrUrl?: string; amount?: number }> {
  const branch = await requireBranch();
  if (!midtransSiap()) return { ok: false, message: "Midtrans belum diatur di server (MIDTRANS_SERVER_KEY)." };
  const k = await hitungKeranjang(branch.id, input);
  if ("error" in k) return { ok: false, message: k.error };
  const amount = nominal == null ? k.total : int(nominal);
  if (!amount || amount > k.total) return { ok: false, message: "Nominal QRIS harus 1 s.d. total." };
  // QRIS sudah lunas tapi notanya gagal tersimpan (server putus) → kasir ulang keranjang yang sama → pakai QRIS lama, tidak bayar 2x
  // QRIS lama yang masih PENDING di Hub (halaman berhenti mengecek) bisa sudah dibayar → tanya Midtrans dulu
  const lama = await prisma.posQris.findMany({ where: { branchId: branch.id, amount, status: { in: ["PAID", "PENDING"] }, notaNo: null, createdAt: { gte: new Date(Date.now() - 12 * 3600_000) } }, orderBy: { createdAt: "desc" }, take: 5 });
  for (const q of lama.filter((x) => x.status === "PENDING")) {
    const st = await qrisStatus(q.id).catch(() => "PENDING");
    if (st !== "PENDING") await prisma.posQris.update({ where: { id: q.id }, data: { status: st, paidAt: st === "PAID" ? new Date() : null } });
    if (st === "PAID") q.status = "PAID";
  }
  const lunas = lama.find((x) => x.status === "PAID");
  if (lunas) return { ok: true, id: lunas.id, qrUrl: lunas.qrUrl, amount };
  const id = `POS-${notaPrefix(branch.name)}-${Date.now().toString(36).toUpperCase()}`;
  const c = await qrisCharge(id, amount);
  if ("error" in c) return { ok: false, message: `QRIS gagal: ${c.error}` };
  await prisma.posQris.create({ data: { id, branchId: branch.id, amount, qrUrl: c.qrUrl } });
  return { ok: true, id, qrUrl: c.qrUrl, amount };
}

export async function posQrisCek(id: string): Promise<string> {
  const branch = await requireBranch();
  const q = await prisma.posQris.findUnique({ where: { id } });
  if (!q || q.branchId !== branch.id) return "TIDAK_ADA";
  if (q.status !== "PENDING") return q.status;
  const s = await qrisStatus(id);
  if (s !== "PENDING") await prisma.posQris.update({ where: { id }, data: { status: s, paidAt: s === "PAID" ? new Date() : null } });
  return s;
}

// ---------- Tutup shift (hitung kas buta) ----------

/** Kasir isi uang tunai fisik di laci TANPA melihat angka sistem. Selisih hanya dikirim ke Kepala Toko & Owner. */
export async function posTutupShift(input: { userId: string; hitung: number; catatan: string }): Promise<Res> {
  const branch = await requireBranch();
  const u = await pengguna(branch.id, input.userId);
  if (!u) return { ok: false, message: "Pengguna kasir tidak valid." };
  const hari = awalHariWib();
  const lalu = await prisma.posShift.findFirst({ where: { branchId: branch.id, createdAt: { gte: hari } }, orderBy: { createdAt: "desc" } });
  const sejak = lalu?.createdAt ?? hari;
  const [nota, retur] = await Promise.all([
    prisma.salesReport.findMany({ where: { branchId: branch.id, photoKey: "", createdAt: { gte: sejak } }, select: { payments: true } }),
    prisma.posApproval.findMany({ where: { kind: "RETUR", branchId: branch.id, status: "SETUJU", decidedAt: { gte: sejak } }, select: { data: true } }),
  ]);
  const bayar = nota.flatMap((r) => r.payments as { method: string; amount: number }[]);
  const masuk = bayar.filter((p) => p.method === "Tunai").reduce((m, p) => m + p.amount, 0);
  // Non-tunai (EDC debit/kredit per bank, QRIS, transfer) per metode → ikut dikirim di laporan tutup kasir.
  const non = new Map<string, { total: number; n: number }>();
  for (const p of bayar) if (p.method !== "Tunai" && p.amount > 0) { const x = non.get(p.method) ?? { total: 0, n: 0 }; x.total += p.amount; x.n++; non.set(p.method, x); }
  const rincian = [...non].sort(([a], [b]) => a.localeCompare(b)).map(([m, x]) => `${m}: ${rpx(x.total)} (${x.n} trx)`);
  const totalNon = [...non.values()].reduce((n, x) => n + x.total, 0);
  const keluar = retur.map((r) => r.data as ReturData).filter((d) => d.method === "Tunai").reduce((n, d) => n + d.refund, 0);
  const sistem = masuk - keluar; // tanpa modal: kasir hanya hitung uang hasil penjualan
  const hitungan = int(input.hitung);
  const selisih = hitungan - sistem;
  const s = await prisma.posShift.create({ data: { branchId: branch.id, userId: u.id, sejak, hitung: hitungan, sistem, selisih, catatan: input.catatan.trim().slice(0, 200) || null } });
  const judul = `Tutup kasir ${branch.name} · ${u.nickname || u.fullName}: ${selisih === 0 ? "kas cocok" : `selisih ${selisih > 0 ? "+" : "−"}${rpx(Math.abs(selisih))}`}`;
  const kas = `Tunai: hitung ${rpx(hitungan)} · sistem ${rpx(sistem)} (tunai masuk ${rpx(masuk)} − refund ${rpx(keluar)}, tanpa modal)`;
  const non2 = rincian.length ? `Non-tunai ${rpx(totalNon)}:\n${rincian.join("\n")}` : "Non-tunai: tidak ada";
  const n = { type: "pos_shift", title: judul, body: `${kas}\n${non2}`.slice(0, 1000), link: "/cabang/kontrol-kasir" };
  await notifyBranchHeads(branch.id, n);
  await notifyBosses(n);
  await notifyRole("FINANCE", n);
  const role = u.roles[0]?.role.code;
  const { ip } = await clientMeta();
  if (role) await logActivity({ userId: u.id, activeRole: role, ip }, { action: "pos_tutup_shift", entity: "PosShift", entityId: s.id, after: { hitung: hitungan, sistem, selisih } });
  return { ok: true, message: "Kasir ditutup. Hitungan kas + data EDC/QRIS masuk ke Hub (Kontrol Kasir)." };
}

// ---------- Ambil pre-order & raket stringing (data tirtonic.com) ----------

export async function posAmbilCari(phoneRaw: string): Promise<{ ok: boolean; message?: string; data?: WebAmbil }> {
  await requireBranch();
  const phone = normPhone(phoneRaw);
  if (!phone) return { ok: false, message: "Isi nomor WA pelanggan." };
  if (!websiteReady()) return { ok: false, message: "Tirtonichub belum tersambung ke tirtonic.com (POINTS_API_SECRET)." };
  try {
    return { ok: true, data: await webAmbil(phone) };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "tirtonic.com tidak menjawab." };
  }
}

/** Serahkan barang ke pelanggan → status di tirtonic.com (pre-order: diambil di toko; stringing: sudah diambil). */
export async function posAmbilSerah(input: { cashierId: string; kind: "preorder" | "stringing" | "order"; ref: string }): Promise<Res> {
  const branch = await requireBranch();
  const u = await pengguna(branch.id, input.cashierId);
  if (!u) return { ok: false, message: "Pengguna kasir tidak valid." };
  if (!["preorder", "stringing", "order"].includes(input.kind)) return { ok: false, message: "Jenis tidak valid." };
  try {
    await webSerahkan(input.kind, input.ref);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Gagal." };
  }
  const role = u.roles[0]?.role.code;
  const { ip } = await clientMeta();
  if (role) await logActivity({ userId: u.id, activeRole: role, ip }, { action: input.kind === "preorder" ? "pos_ambil_po" : input.kind === "order" ? "pos_ambil_pesanan" : "pos_ambil_senar", entity: "TirtonicCom", entityId: input.ref, after: { cabang: branch.name } });
  return { ok: true, message: "Tercatat sudah diambil." };
}

// ---------- Promo otomatis (Tirtonic Channel) ----------

export async function simpanPromo(input: { sku: string; nama: string; beli: number; pct: number }): Promise<Res> {
  const ctx = await requireMenu("pos");
  const beli = int(input.beli), pct = int(input.pct);
  if (!input.sku.trim() || !input.nama.trim() || beli < 1 || pct < 1 || pct > 100) return { ok: false, message: "Isi SKU, nama, beli ≥ 1 dan diskon 1–100%." };
  if (!(await hargaResmi([input.sku])).size) return { ok: false, message: "SKU tidak ada di Produk Master." };
  const p = await prisma.posPromo.create({ data: { sku: input.sku.trim(), nama: input.nama.trim().slice(0, 80), beli, pct } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "pos_promo", entity: "PosPromo", entityId: p.id, after: p });
  return { ok: true };
}

export async function hapusPromo(id: string): Promise<Res> {
  const ctx = await requireMenu("pos");
  await prisma.posPromo.delete({ where: { id } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "pos_promo_hapus", entity: "PosPromo", entityId: id });
  return { ok: true };
}

// ---------- Campaign layar depan ----------

const CAMPAIGN_MIME: Record<string, { ext: string; video: boolean; max: number }> = {
  "image/jpeg": { ext: "jpg", video: false, max: 5 << 20 },
  "image/png": { ext: "png", video: false, max: 5 << 20 },
  "image/webp": { ext: "webp", video: false, max: 5 << 20 },
  "image/gif": { ext: "gif", video: false, max: 10 << 20 },
  "video/mp4": { ext: "mp4", video: true, max: 20 << 20 },
};

/** Tirtonic Channel: upload campaign (gambar/video) untuk layar pembeli. branchId kosong = semua cabang. */
export async function uploadPosCampaign(input: { title: string; base64: string; mime: string; branchId: string | null }): Promise<Res> {
  const ctx = await requireSalahSatu(["pos", "pos-banner"], "manage");
  const t = CAMPAIGN_MIME[input.mime];
  if (!t) return { ok: false, message: "Format harus JPG, PNG, WebP, GIF, atau MP4." };
  const body = Buffer.from(input.base64, "base64");
  if (!body.length) return { ok: false, message: "File kosong." };
  if (body.length > t.max) return { ok: false, message: `File terlalu besar (maks ${t.max >> 20} MB).` };
  const key = makeKey("pos-campaign", t.ext);
  await putObject(key, body, input.mime);
  const c = await prisma.posCampaign.create({
    data: { title: input.title.trim().slice(0, 120) || "Campaign", mediaKey: key, isVideo: t.video, branchId: input.branchId || null },
  });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "pos_campaign_upload", entity: "PosCampaign", entityId: c.id });
  return { ok: true };
}

export async function togglePosCampaign(id: string, active: boolean): Promise<Res> {
  await requireSalahSatu(["pos", "pos-banner"], "manage");
  await prisma.posCampaign.update({ where: { id }, data: { active } });
  return { ok: true };
}

export async function deletePosCampaign(id: string): Promise<Res> {
  const ctx = await requireSalahSatu(["pos", "pos-banner"], "manage");
  await prisma.posCampaign.delete({ where: { id } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "pos_campaign_delete", entity: "PosCampaign", entityId: id });
  return { ok: true };
}

/** Buka laci manual dari menu kasir (APK): dicatat di log aktivitas. */
/** Kasir minta izin buka laci (menu POS) → WA ke Owner; laci baru terbuka setelah "setuju" (posBukaLaci). */
export async function posMintaLaci(userId: string, alasan: string): Promise<Res & { id?: string }> {
  const branch = await requireBranch();
  const u = await pengguna(branch.id, userId);
  if (!u) return { ok: false, message: "Pengguna kasir tidak valid." };
  if (!alasan.trim()) return { ok: false, message: "Isi alasan buka laci." };
  const r = await mintaSetuju("LACI", branch.id, u.id, { alasan: alasan.trim().slice(0, 200) }, [
    `🔓 Buka laci kasir ${branch.name}`,
    `Kasir: ${u.nickname || u.fullName}`,
    `Alasan: ${alasan.trim().slice(0, 200)}`,
  ].join("\n"));
  if ("error" in r) return { ok: false, message: r.error };
  return { ok: true, id: r.id, message: r.terkirim ? "WA terkirim ke Owner. Menunggu balasan…" : "WA gagal terkirim — minta Owner setujui dari Tirtonichub (menu Kontrol Kasir)." };
}

/** Catat buka laci. Dengan approvalId: izin Owner dipakai sekali (SETUJU → DIPAKAI). Tanpa: mode uji (IZIN_LACI=false di POS). */
export async function posBukaLaci(userId: string, approvalId?: string): Promise<Res> {
  const branch = await requireBranch();
  const u = await pengguna(branch.id, userId);
  if (!u) return { ok: false, message: "Pengguna kasir tidak valid." };
  if (approvalId) {
    const pakai = await prisma.posApproval.updateMany({ where: { id: approvalId, kind: "LACI", branchId: branch.id, status: "SETUJU" }, data: { status: "DIPAKAI" } });
    if (!pakai.count) return { ok: false, message: "Izin buka laci tidak ada / sudah dipakai." };
  }
  const role = u.roles[0]?.role.code;
  const { ip } = await clientMeta();
  if (role) await logActivity({ userId: u.id, activeRole: role, ip }, { action: "pos_buka_laci", entity: approvalId ? "PosApproval" : "Branch", entityId: approvalId ?? branch.id });
  return { ok: true };
}

// ---------- Nota pesanan online ----------

/** Pesanan online (Shopee/Tokopedia/website) yang di-reply admin grup WA dengan nama cabang ini, 14 hari terakhir. */
export async function posNotaOnline() {
  const branch = await requireBranch();
  const { cabangBarang } = await import("@/server/marketplace/nota-online");
  type P = import("@/server/marketplace/nota-online").Pisah;
  // pesanan yang sebagian produknya dipisah (reply foto grup) ke cabang ini → nota khusus produk itu
  const pisah = new Map((await prisma.akSetting.findMany({ where: { key: { startsWith: "pisah:" } } })).map((r) => [r.key.slice(6), JSON.parse(r.value) as P]));
  // barang yang sudah ditukar OS (Tukar Barang): nama pengganti ditampilkan di nota; cabang tetap ikut nama asal
  const tukar = new Map((await prisma.akSetting.findMany({ where: { key: { startsWith: "tukar:" } } })).map((r) => [r.key.slice(6), JSON.parse(r.value) as { dari: string; ke: string }[]]));
  const keSini = [...pisah].filter(([, v]) => Object.values(v).some((x) => x.b === branch.id)).map(([k]) => { const [platform, ...sn] = k.split(":"); return { platform, orderSn: sn.join(":") }; });
  const os = await prisma.marketplaceOrder.findMany({
    where: { OR: [{ branchId: branch.id }, ...keSini], orderedAt: { gte: new Date(Date.now() - 14 * 86_400_000) } },
    orderBy: { orderedAt: "desc" },
    take: 400, // ponytail: Jogja ±15 pesanan/hari → 14 hari muat; paginasi kalau modal jadi berat
  });
  return os.flatMap((o) => {
    const p = pisah.get(`${o.platform}:${o.orderSn}`) ?? {};
    const tk = tukar.get(`${o.platform}:${o.orderSn}`) ?? [];
    const semua = ((o.items as { name?: string; qty?: number; price?: number }[] | null) ?? []).map((i) => ({ name: tk.find((t) => t.dari === i.name)?.ke ?? i.name ?? "-", qty: i.qty ?? 1, price: i.price ?? 0, c: cabangBarang(p, i.name ?? "") }));
    const kotor = (ls: typeof semua) => ls.reduce((n, l) => n + l.price * l.qty, 0);
    // potongan pesanan (kupon, mis. B1G1) dibagi rata ke semua produk; ongkir (total > harga barang) tidak ikut dibagi
    const f = Math.min(1, o.total / (kotor(semua) || 1));
    const nilai = (ls: typeof semua) => Math.round(kotor(ls) * f);
    const dasar = { platform: o.platform, orderSn: o.orderSn, buyer: o.recipient ?? o.buyer, payment: o.payment, orderedAt: o.orderedAt.toISOString() };
    const out = [];
    if (o.branchId === branch.id) {
      const lain = semua.filter((l) => l.c && l.c.b !== branch.id);
      const ini = semua.filter((l) => !lain.includes(l));
      if (ini.length) out.push({ ...dasar, id: o.id, total: o.total - nilai(lain), notaAt: o.notaAt?.toISOString() ?? null, lines: ini.map((l) => ({ name: l.name, qty: l.qty, price: l.price })) });
    } else {
      const ini = semua.filter((l) => l.c?.b === branch.id);
      if (ini.length) out.push({ ...dasar, id: `${o.id}:pisah`, total: nilai(ini), notaAt: ini.find((l) => l.c?.n)?.c?.n ?? null, lines: ini.map((l) => ({ name: l.name, qty: l.qty, price: l.price })) });
    }
    return out;
  });
}

/** Tandai nota online sudah dicetak. Cetak pertama = penjualan masuk rekap (cetak ulang tidak mengubah tanggal). */
export async function posNotaOnlineCetak(id: string, userId?: string): Promise<Res> {
  const branch = await requireBranch();
  let n = { count: 0 };
  if (id.endsWith(":pisah")) {
    // nota produk yang dipisah ke cabang ini: tandai dicetak di AkSetting pisah; rekap tetap 1 nota per pesanan
    id = id.slice(0, -6);
    const o = await prisma.marketplaceOrder.findUnique({ where: { id }, select: { platform: true, orderSn: true } });
    const { bacaPisah, kunciPisah } = await import("@/server/marketplace/nota-online");
    const p = o ? await bacaPisah(o.platform, o.orderSn) : {};
    const baru = Object.values(p).filter((x) => x.b === branch.id && !x.n);
    if (o && baru.length) {
      for (const x of baru) x.n = new Date().toISOString();
      await prisma.akSetting.update({ where: { key: kunciPisah(o.platform, o.orderSn) }, data: { value: JSON.stringify(p) } });
      n = { count: 1 };
    }
  } else n = await prisma.marketplaceOrder.updateMany({ where: { id, branchId: branch.id, notaAt: null }, data: { notaAt: new Date() } });
  if (n.count) {
    const u = userId ? await pengguna(branch.id, userId) : null;
    const { notaSaatCetak } = await import("@/server/marketplace/nota-otomatis");
    await notaSaatCetak(id, u?.id ?? null).catch((e) => console.error("[nota online] rekap", e));
  }
  return { ok: true };
}

// --- Minta barang ke Hub (antrian WMS → transfer cabang) ---
const ALASAN_MINTA = ["PEMBELI", "PAJANG", "HABIS"];
export type MintaPos = { id: string; nama: string; qty: number; alasan: string; pembeli: string | null; status: string; createdAt: string };

export async function posMintaBarang(input: { cashierId: string; sku: string; qty: number; alasan: string; pembeli?: string; pembeliHp?: string; catatan?: string }): Promise<Res> {
  const branch = await requireBranch();
  const u = await pengguna(branch.id, input.cashierId);
  if (!u) return { ok: false, message: "Pengguna kasir tidak valid." };
  if (!rateLimit(`minta:${u.id}`, 30, 3600)) return { ok: false, message: "Terlalu banyak permintaan, coba lagi nanti." };
  if (!ALASAN_MINTA.includes(input.alasan)) return { ok: false, message: "Pilih alasan." };
  if (!Number.isInteger(input.qty) || input.qty < 1 || input.qty > 99) return { ok: false, message: "Jumlah 1–99." };
  const pembeli = input.pembeli?.trim().slice(0, 80) || null;
  const pembeliHp = input.pembeliHp ? normPhone(input.pembeliHp) : null;
  if (input.alasan === "PEMBELI" && (!pembeli || !pembeliHp)) return { ok: false, message: "Isi nama & nomor HP pembeli yang menunggu." };
  const b = [...(await barangAccurate([input.sku])).values()][0];
  if (!b) return { ok: false, message: "Barang tidak ada di Produk Accurate." };
  const ada = await prisma.permintaanBarang.findFirst({ where: { branchId: branch.id, sku: b.sku, status: "DIMINTA", alasan: input.alasan, pembeliHp } });
  if (ada) return { ok: false, message: "Barang ini sudah diminta dan masih menunggu diproses." };
  const p = await prisma.permintaanBarang.create({
    data: { branchId: branch.id, sku: b.sku, nama: b.name, qty: input.qty, alasan: input.alasan, pembeli, pembeliHp, catatan: input.catatan?.trim().slice(0, 200) || null, dibuatBy: u.id, kabarAt: input.alasan === "PEMBELI" ? new Date() : null },
  });
  const { kabar, kepala, timWms, BASE } = await import("@/server/pindah-barang");
  const cab = branch.name.split(/\s+/).pop();
  if (input.alasan === "PEMBELI") {
    // Pembeli menunggu → langsung ke tim WMS & kepala cabang (yang lain masuk ringkasan 2 jam).
    await kabar([...(await timWms()), ...(await kepala(branch.id))], `🔥 ${cab} minta ${b.name} ×${input.qty} — pembeli menunggu (${pembeli}). Diminta ${u.nickname ?? u.fullName}.\n${BASE}/wms/permintaan`);
  }
  const { ip } = await clientMeta();
  await logActivity({ userId: u.id, activeRole: "SALES", ip }, { action: "pos_minta_barang", entity: "PermintaanBarang", entityId: p.id, after: { sku: b.sku, qty: input.qty, alasan: input.alasan } });
  return { ok: true, message: `Permintaan ${b.name} ×${input.qty} terkirim ke tim gudang.` };
}

/** 20 permintaan terakhir cabang ini (status untuk sales di POS). */
export async function posPermintaanCabang(): Promise<MintaPos[]> {
  const branch = await requireBranch();
  const rows = await prisma.permintaanBarang.findMany({ where: { branchId: branch.id }, orderBy: { createdAt: "desc" }, take: 20 });
  return rows.map((r) => ({ id: r.id, nama: r.nama, qty: r.qty, alasan: r.alasan, pembeli: r.pembeli, status: r.status, createdAt: r.createdAt.toISOString() }));
}

/** After sales (retur/cancel) yang barangnya dikirim balik ke cabang ini (atau belum ada cabang penyiap). */
export async function posAfterSales() {
  const branch = await requireBranch();
  const rows = await prisma.afterSales.findMany({
    where: { status: "DIAJUKAN", jenis: { in: ["RETUR", "CANCEL"] }, OR: [{ branchId: branch.id }, { branchId: null }] },
    orderBy: { diajukanAt: "asc" },
    take: 50,
    select: { id: true, jenis: true, notaNo: true, nama: true, alasan: true, diajukanAt: true },
  });
  return rows.map((r) => ({ ...r, diajukanAt: r.diajukanAt?.toISOString() ?? "" }));
}

/** Sales terima barang after sales → Stock Room dikabari untuk cek, customer dikabari barang sedang dicek. */
export async function posAfterSalesTerima(cashierId: string, id: string): Promise<Res> {
  const branch = await requireBranch();
  const u = await pengguna(branch.id, cashierId);
  if (!u) return { ok: false, message: "Pengguna kasir tidak valid." };
  const r = await prisma.afterSales.findUnique({ where: { id } });
  if (!r || r.status !== "DIAJUKAN" || (r.branchId && r.branchId !== branch.id)) return { ok: false, message: "Pengajuan tidak ada / sudah diterima." };
  const x = await prisma.afterSales.update({ where: { id }, data: { status: "DITERIMA", branchId: branch.id, diterimaAt: new Date(), diterimaBy: u.id } });
  const { kabarDiterima } = await import("@/server/after-sales");
  await kabarDiterima(x, branch.name.replace(/^Tirtonic\s+/i, ""));
  const { ip } = await clientMeta();
  await logActivity({ userId: u.id, activeRole: "SALES", ip }, { action: "pos_after_sales_terima", entity: "AfterSales", entityId: id, after: { notaNo: r.notaNo } });
  return { ok: true, message: `Barang ${r.notaNo} diterima. Stock Room & customer sudah dikabari.` };
}

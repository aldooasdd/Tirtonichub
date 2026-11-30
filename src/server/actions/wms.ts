"use server";

import { revalidatePath } from "next/cache";
import { requireWms } from "@/server/auth/rbac";
import { catatGerak, ulangGerak } from "@/server/stok-gerak";
import { prisma } from "@/server/db";
import { bacaKode, katalogWms, lupakanKatalog, type HasilScan } from "@/server/wms";
import { DOK, deltaDok, gabungSku, nomorDok, statusTerima } from "@/lib/wms";
import { notifyAdmins, notifyBosses, notifyRole } from "@/server/notify";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";

/** Kartu Stok: ulangi sinkron gerak yang gagal ke Shopee/Tokopedia. */
export async function ulangSinkron(fd: FormData): Promise<void> {
  const ctx = await requireWms();
  const id = String(fd.get("id") ?? "");
  const r = await ulangGerak(id);
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_ulang_sinkron", entity: "StokGerak", entityId: id, after: r });
  revalidatePath("/wms/kartu-stok");
}

// --- Scan (dipakai semua layar WMS) ---
export async function wmsScan(code: string): Promise<HasilScan> {
  await requireWms();
  return bacaKode(code);
}

// --- Transfer antar cabang ---
type BarisTrf = { sku: string; nama: string; qty: number };
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Gagal.");

async function nomorBaru(prefix: string, hitung: (awal: string) => Promise<number>) {
  const awal = nomorDok(prefix, new Date(), 0).slice(0, -3);
  return nomorDok(prefix, new Date(), (await hitung(awal)) + 1);
}

/** Buat transfer (draft) atau langsung kirim. */
export async function buatTransfer(input: { dariId: string; keId: string; catatan: string; items: BarisTrf[]; kirim: boolean }): Promise<{ ok: boolean; message: string; id?: string }> {
  const ctx = await requireWms();
  const items = gabungSku(input.items.filter((i) => i.sku.trim()));
  if (!input.dariId || !input.keId || input.dariId === input.keId) return { ok: false, message: "Pilih cabang asal dan tujuan yang berbeda." };
  if (!items.length) return { ok: false, message: "Belum ada barang." };
  if (items.some((i) => !Number.isInteger(i.qty) || i.qty < 1 || i.qty > 9999)) return { ok: false, message: "Jumlah harus angka bulat 1–9999." };
  let id = "";
  for (let coba = 0; coba < 3 && !id; coba++) {
    const no = await nomorBaru("TRF", (awal) => prisma.transfer.count({ where: { no: { startsWith: awal } } }));
    try {
      id = (
        await prisma.transfer.create({
          data: { no, dariId: input.dariId, keId: input.keId, catatan: input.catatan.trim() || null, dibuatBy: ctx.userId, items: { create: items.map((i) => ({ sku: i.sku, nama: i.nama, qtyKirim: i.qty })) } },
        })
      ).id;
    } catch {
      /* nomor bentrok → ulang */
    }
  }
  if (!id) return { ok: false, message: "Gagal membuat nomor transfer, coba lagi." };
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_transfer_buat", entity: "Transfer", entityId: id, after: { ...input } });
  if (input.kirim) {
    const r = await kirimInternal(id, ctx.userId);
    return { ...r, id };
  }
  revalidatePath("/wms/transfer");
  return { ok: true, message: "Draft transfer tersimpan.", id };
}

async function kirimInternal(id: string, userId: string): Promise<{ ok: boolean; message: string }> {
  // status dikunci dulu supaya klik ganda tidak memotong stok dua kali
  const kunci = await prisma.transfer.updateMany({ where: { id, status: "DRAFT" }, data: { status: "DIKIRIM", dikirimBy: userId, dikirimAt: new Date() } });
  if (!kunci.count) return { ok: false, message: "Transfer sudah dikirim / dibatalkan." };
  const t = await prisma.transfer.findUniqueOrThrow({ where: { id }, include: { items: true } });
  const gagal: string[] = [];
  for (const i of t.items) {
    const r = await catatGerak({ sku: i.sku, nama: i.nama, branchId: t.dariId, jenis: "TRANSFER_KELUAR", qty: -i.qtyKirim, refType: "TRANSFER", refId: t.no, userId });
    if (!r.ok) gagal.push(i.nama);
  }
  lupakanKatalog();
  revalidatePath("/wms/transfer");
  revalidatePath("/wms/kartu-stok");
  return { ok: !gagal.length, message: gagal.length ? `Terkirim, tapi stok ${gagal.length} barang gagal dipotong di marketplace (${gagal.join(", ")}). Ulangi dari Kartu Stok.` : `Transfer ${t.no} dikirim. Stok cabang asal sudah dipotong.` };
}

export async function kirimTransfer(id: string) {
  const ctx = await requireWms();
  try {
    return await kirimInternal(id, ctx.userId);
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function batalTransfer(id: string) {
  const ctx = await requireWms();
  const r = await prisma.transfer.updateMany({ where: { id, status: "DRAFT" }, data: { status: "BATAL" } });
  const { ip } = await clientMeta();
  if (r.count) await logActivity({ ...ctx, ip }, { action: "wms_transfer_batal", entity: "Transfer", entityId: id });
  revalidatePath("/wms/transfer");
  return { ok: !!r.count, message: r.count ? "Transfer dibatalkan." : "Hanya draft yang bisa dibatalkan." };
}

/** Terima di cabang tujuan: qty diterima per baris → stok tujuan + (TRANSFER_MASUK). Selisih → notif Boss & WMS. */
export async function terimaTransfer(id: string, terima: Record<string, number>) {
  const ctx = await requireWms();
  const t0 = await prisma.transfer.findUnique({ where: { id }, include: { items: true } });
  if (!t0 || t0.status !== "DIKIRIM") return { ok: false, message: "Transfer ini tidak sedang menunggu diterima." };
  if (Object.values(terima).some((q) => !Number.isInteger(q) || q < 0 || q > 9999)) return { ok: false, message: "Jumlah diterima harus angka bulat 0–9999." };
  const items = t0.items.map((i) => ({ ...i, qtyTerima: terima[i.id] ?? 0 }));
  const status = statusTerima(items);
  const kunci = await prisma.transfer.updateMany({ where: { id, status: "DIKIRIM" }, data: { status, diterimaBy: ctx.userId, diterimaAt: new Date() } });
  if (!kunci.count) return { ok: false, message: "Transfer sudah diterima." };
  const gagal: string[] = [];
  for (const i of items) {
    await prisma.transferItem.update({ where: { id: i.id }, data: { qtyTerima: i.qtyTerima } });
    if (!i.qtyTerima) continue;
    const r = await catatGerak({ sku: i.sku, nama: i.nama, branchId: t0.keId, jenis: "TRANSFER_MASUK", qty: i.qtyTerima, refType: "TRANSFER", refId: t0.no, userId: ctx.userId });
    if (!r.ok) gagal.push(i.nama);
  }
  if (status === "SELISIH") {
    const beda = items.filter((i) => i.qtyKirim !== i.qtyTerima).map((i) => `${i.nama}: kirim ${i.qtyKirim}, terima ${i.qtyTerima}`).join("\n");
    const n = { type: "wms_transfer_selisih", title: `Transfer ${t0.no} selisih`, body: beda.slice(0, 900), link: `/wms/transfer/${id}` };
    await Promise.all([notifyBosses(n), notifyRole("WMS", n)]).catch(() => {});
  }
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_transfer_terima", entity: "Transfer", entityId: id, after: { status, terima } });
  lupakanKatalog();
  revalidatePath("/wms/transfer");
  revalidatePath(`/wms/transfer/${id}`);
  return {
    ok: !gagal.length,
    message: `${status === "SELISIH" ? "Diterima dengan SELISIH — Boss & WMS diberi tahu." : "Diterima lengkap."}${gagal.length ? ` Stok ${gagal.length} barang gagal ditambah di marketplace, ulangi dari Kartu Stok.` : ""}`,
  };
}

// --- Stock opname ---
export type BarisOpname = { id: string; sku: string; nama: string; harga: number; sistem: number; fisik: number; dihitung: boolean };
const pilihBaris = { id: true, sku: true, nama: true, harga: true, sistem: true, fisik: true, dihitung: true } as const;

export async function buatOpname(branchId: string, cakupan: "SEMUA" | "SEBAGIAN", catatan: string): Promise<{ ok: boolean; message: string; id?: string }> {
  const ctx = await requireWms();
  const { toko, items } = await katalogWms();
  if (!toko.some((t) => t.id === branchId && t.keys.length)) return { ok: false, message: "Cabang ini belum punya gudang marketplace." };
  const snap = cakupan === "SEMUA"
    ? items.flatMap((i) => {
        const s = i.stocks.filter((x) => x.branchId === branchId);
        return s.length ? [{ sku: i.sku, nama: i.variant && !i.name.includes(i.variant) ? `${i.name} · ${i.variant}` : i.name, harga: Math.round(i.price), sistem: s.reduce((n, x) => n + x.stock, 0) }] : [];
      })
    : [];
  let id = "";
  for (let coba = 0; coba < 3 && !id; coba++) {
    const no = await nomorBaru("OPN", (awal) => prisma.opname.count({ where: { no: { startsWith: awal } } }));
    try {
      id = (await prisma.opname.create({ data: { no, branchId, cakupan, catatan: catatan.trim() || null, dibuatBy: ctx.userId, items: { create: gabungSkuOpname(snap) } } })).id;
    } catch {
      /* nomor bentrok → ulang */
    }
  }
  if (!id) return { ok: false, message: "Gagal membuat opname, coba lagi." };
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_opname_buat", entity: "Opname", entityId: id, after: { branchId, cakupan, sku: snap.length } });
  return { ok: true, message: "Opname dimulai.", id };
}
const gabungSkuOpname = <T extends { sku: string }>(rows: T[]) => [...new Map(rows.map((r) => [r.sku.toLowerCase(), r])).values()];

async function opnameDraft(id: string) {
  const o = await prisma.opname.findUnique({ where: { id }, select: { id: true, branchId: true, status: true, asing: true } });
  if (!o || o.status !== "DRAFT") throw new Error("Opname ini sudah diajukan / ditutup.");
  return o;
}

/** 1 scan = +1 (EPC dihitung sekali per opname). Tag milik cabang lain → daftar terpisah, tidak dihitung. */
export async function opnameHitung(id: string, sku: string, epc?: string): Promise<{ row?: BarisOpname; info?: string }> {
  await requireWms();
  const o = await opnameDraft(id);
  if (epc) {
    const tag = await prisma.rfidTag.findUnique({ where: { epc }, select: { branchId: true } });
    if (tag?.branchId && tag.branchId !== o.branchId) {
      await opnameAsing(id, epc, "Tag tercatat di cabang lain");
      return { info: `Tag ${epc.slice(-6)} tercatat di cabang lain — tidak dihitung.` };
    }
  }
  const { byKey } = await katalogWms();
  const it = byKey.get(sku.toLowerCase());
  if (!it) return { info: `SKU ${sku} tidak ada di Produk Master.` };
  const nama = it.variant && !it.name.includes(it.variant) ? `${it.name} · ${it.variant}` : it.name;
  const sistem = it.stocks.filter((x) => x.branchId === o.branchId).reduce((n, x) => n + x.stock, 0);
  // Baris belum ada (opname SEBAGIAN / barang baru): snapshot stok sistem saat pertama di-scan.
  await prisma.opnameItem.upsert({ where: { opnameId_sku: { opnameId: id, sku: it.sku } }, create: { opnameId: id, sku: it.sku, nama, harga: Math.round(it.price), sistem }, update: {} }).catch(() => {});
  const r = await prisma.opnameItem.updateMany({
    where: { opnameId: id, sku: it.sku, ...(epc ? { NOT: { epcs: { has: epc } } } : {}) },
    data: { fisik: { increment: 1 }, dihitung: true, ...(epc ? { epcs: { push: epc } } : {}) },
  });
  const row = await prisma.opnameItem.findUnique({ where: { opnameId_sku: { opnameId: id, sku: it.sku } }, select: pilihBaris });
  return { row: row ?? undefined, info: r.count ? undefined : "Tag sudah dihitung." };
}

/** Ketik jumlah fisik langsung (barang tanpa tag). */
export async function opnameSet(id: string, itemId: string, fisik: number): Promise<{ row?: BarisOpname; info?: string }> {
  await requireWms();
  await opnameDraft(id);
  if (!Number.isInteger(fisik) || fisik < 0 || fisik > 99999) return { info: "Jumlah harus angka bulat ≥ 0." };
  const row = await prisma.opnameItem.update({ where: { id: itemId, opnameId: id }, data: { fisik, dihitung: true }, select: pilihBaris });
  return { row };
}

export async function opnameAsing(id: string, epc: string, alasan: string) {
  await requireWms();
  const o = await opnameDraft(id);
  const list = (o.asing as { epc: string; alasan: string }[] | null) ?? [];
  if (!list.some((x) => x.epc === epc)) await prisma.opname.update({ where: { id }, data: { asing: [...list, { epc, alasan }] } });
}

/** Ajukan ke Boss/Admin. SKU yang belum dihitung = fisik 0 (sudah dikonfirmasi di layar). */
export async function ajukanOpname(id: string) {
  const ctx = await requireWms();
  const r = await prisma.opname.updateMany({ where: { id, status: "DRAFT" }, data: { status: "MENUNGGU", diajukanAt: new Date() } });
  if (!r.count) return { ok: false, message: "Opname sudah diajukan." };
  const o = await prisma.opname.findUniqueOrThrow({ where: { id }, include: { items: { select: { sistem: true, fisik: true, harga: true } } } });
  const nilai = o.items.reduce((n, i) => n + (i.fisik - i.sistem) * i.harga, 0);
  const n = { type: "wms_opname", title: `Opname ${o.no} menunggu persetujuan`, body: `${o.items.filter((i) => i.fisik !== i.sistem).length} SKU selisih, nilai ${nilai.toLocaleString("id-ID")}`, link: `/wms/opname/${id}` };
  await Promise.all([notifyBosses(n), notifyAdmins(n)]).catch(() => {});
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_opname_ajukan", entity: "Opname", entityId: id });
  revalidatePath(`/wms/opname/${id}`);
  return { ok: true, message: "Diajukan. Menunggu persetujuan Boss/Admin." };
}

/** Boss/Admin: setujui → stok marketplace cabang digeser (fisik − sistem snapshot); tolak → kembali draft; batal. */
export async function putusOpname(id: string, aksi: "SETUJU" | "TOLAK" | "BATAL") {
  const ctx = await requireWms();
  if (aksi !== "BATAL" && !ctx.allRoles.some((r) => r === "BOSS" || r === "ADMIN")) return { ok: false, message: "Hanya Boss/Admin yang bisa menyetujui." };
  const { ip } = await clientMeta();
  if (aksi === "BATAL") {
    const r = await prisma.opname.updateMany({ where: { id, status: { in: ["DRAFT", "MENUNGGU"] } }, data: { status: "BATAL" } });
    if (r.count) await logActivity({ ...ctx, ip }, { action: "wms_opname_batal", entity: "Opname", entityId: id });
    revalidatePath(`/wms/opname/${id}`);
    return { ok: !!r.count, message: r.count ? "Opname dibatalkan." : "Tidak bisa dibatalkan." };
  }
  if (aksi === "TOLAK") {
    const r = await prisma.opname.updateMany({ where: { id, status: "MENUNGGU" }, data: { status: "DRAFT", diajukanAt: null } });
    revalidatePath(`/wms/opname/${id}`);
    return { ok: !!r.count, message: r.count ? "Dikembalikan ke draft untuk dihitung ulang." : "Opname tidak sedang menunggu." };
  }
  const r = await prisma.opname.updateMany({ where: { id, status: "MENUNGGU" }, data: { status: "DISETUJUI", disetujuiBy: ctx.userId, disetujuiAt: new Date() } });
  if (!r.count) return { ok: false, message: "Opname tidak sedang menunggu." };
  const o = await prisma.opname.findUniqueOrThrow({ where: { id }, include: { items: true } });
  const gagal: string[] = [];
  // ponytail: delta dari snapshot (bukan angka absolut) supaya penjualan selama menghitung tidak hilang. Batas: barang terjual tapi ikut terhitung → selisih semu; hitung saat toko tutup.
  for (const i of o.items.filter((x) => x.fisik !== x.sistem && (o.cakupan === "SEMUA" || x.dihitung))) {
    const g = await catatGerak({ sku: i.sku, nama: i.nama, branchId: o.branchId, jenis: "OPNAME", qty: i.fisik - i.sistem, refType: "OPNAME", refId: o.no, userId: ctx.userId, catatan: `sistem ${i.sistem}, fisik ${i.fisik}` });
    if (!g.ok) gagal.push(i.nama);
  }
  await logActivity({ ...ctx, ip }, { action: "wms_opname_setuju", entity: "Opname", entityId: id, after: { gagal } });
  lupakanKatalog();
  revalidatePath(`/wms/opname/${id}`);
  revalidatePath("/wms/kartu-stok");
  return { ok: !gagal.length, message: gagal.length ? `Disetujui. ${gagal.length} barang gagal disinkron, ulangi dari Kartu Stok (filter Gagal sinkron).` : "Disetujui. Stok marketplace cabang sudah disesuaikan." };
}

// --- Cek packing ---
export async function simpanPacking(platform: string, orderSn: string, items: { sku: string; nama: string; qty: number; scan: number }[]) {
  const ctx = await requireWms();
  if (items.some((i) => i.scan !== i.qty)) return { ok: false, message: "Isi paket belum cocok dengan pesanan." };
  await prisma.packingCek.upsert({ where: { platform_orderSn: { platform, orderSn } }, create: { platform, orderSn, items, userId: ctx.userId }, update: { items, userId: ctx.userId, at: new Date() } });
  revalidatePath("/wms/packing");
  return { ok: true, message: `Pesanan ${orderSn} cocok & tercatat.` };
}

// --- Barang masuk & retur ---
export async function simpanDok(input: { jenis: string; branchId: string; pihak: string; ref: string; catatan: string; items: { sku: string; nama: string; qty: number; rusak: number }[] }): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireWms();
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
    const n = await nomorBaru(d.prefix, (awal) => prisma.wmsDok.count({ where: { no: { startsWith: awal } } }));
    try {
      await prisma.wmsDok.create({ data: { no: n, jenis: input.jenis, branchId: input.branchId, pihak: input.pihak.trim() || null, ref: input.ref.trim() || null, catatan: input.catatan.trim() || null, items, userId: ctx.userId } });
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
    const r = await catatGerak({ sku: i.sku, nama: i.nama, branchId: input.branchId, jenis: input.jenis, qty, refType: input.jenis, refId: no, userId: ctx.userId, catatan: [input.pihak, input.ref, i.rusak ? `rusak ${i.rusak}` : ""].filter(Boolean).join(" · ") || null });
    if (!r.ok) gagal.push(i.nama);
  }
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_dok", entity: "WmsDok", entityId: no, after: input });
  lupakanKatalog();
  revalidatePath("/wms/kartu-stok");
  revalidatePath("/wms/terima");
  revalidatePath("/wms/retur");
  return { ok: !gagal.length, message: `${no} tersimpan.${gagal.length ? ` Stok ${gagal.length} barang gagal disinkron (${gagal.join(", ")}), ulangi dari Kartu Stok.` : " Stok marketplace cabang sudah disesuaikan."}` };
}

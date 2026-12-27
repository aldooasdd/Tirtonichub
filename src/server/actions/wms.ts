"use server";

import { revalidatePath } from "next/cache";
import { assert, requireAuth, requireWms, type AuthContext } from "@/server/auth/rbac";
import { can } from "@/server/auth/permissions";
import { BASE, bos, kabar, keAccurate, kepala, namaCabang, nomor, timWms } from "@/server/pindah-barang";
import { putObject } from "@/server/storage";
import { catatGerak, ulangGerak, ulangSemuaGagal } from "@/server/stok-gerak";
import { prisma } from "@/server/db";
import { bacaKode, bacaStokAccurate, opnameJalan, terapkanOpname, katalogWms, KUNCI_STOK, lupakanKatalog, simpanStokAccurate, type Pasangan, simpanDokDb, type DokInput, type HasilScan } from "@/server/wms";
import { gabungSku, nomorDok, statusTerima } from "@/lib/wms";
import { notifyAdmins, notifyBosses, notifyRole } from "@/server/notify";
import { logActivity } from "@/server/activity-log";
import { clientMeta } from "@/server/request-meta";
import { bacaXlsx } from "@/server/xlsx-baca";
import { bacaStok, cabangDari, type StokAcc } from "@/lib/pos-harga";
import { siapkan, cocokkan } from "@/lib/akuntansi/cocok-nama";

/** Kartu Stok: ulangi sinkron gerak yang gagal ke Shopee/Tokopedia. */
export async function ulangSinkron(fd: FormData): Promise<void> {
  const ctx = await requireWms();
  const id = String(fd.get("id") ?? "");
  const r = await ulangGerak(id);
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_ulang_sinkron", entity: "StokGerak", entityId: id, after: r });
  revalidatePath("/wms/kartu-stok");
}

export async function ulangSinkronSemua(): Promise<void> {
  const ctx = await requireWms();
  await ulangSemuaGagal();
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_ulang_sinkron_semua", entity: "StokGerak", entityId: "semua" });
  revalidatePath("/wms/kartu-stok");
}

// --- Scan (dipakai semua layar WMS) ---
export async function wmsScan(code: string): Promise<HasilScan> {
  await requireAuth(); // dipakai juga staf cabang tujuan saat cek isi dus (baca saja)
  return bacaKode(code);
}

// --- Transfer antar cabang ---
type BarisTrf = { sku: string; nama: string; qty: number; epcs?: string[] };
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Gagal.");

async function nomorBaru(prefix: string, hitung: (awal: string) => Promise<number>) {
  const awal = nomorDok(prefix, new Date(), 0).slice(0, -3);
  return nomorDok(prefix, new Date(), (await hitung(awal)) + 1);
}

/** Tag RFID boleh dikirim: tercatat di cabang asal (atau belum bercabang) dan tidak sedang ada di transfer lain. */
async function cekTag(epcs: string[], dariId: string, kecuali?: string): Promise<string | null> {
  if (!epcs.length) return null;
  const cab = await namaCabang();
  const tags = await prisma.rfidTag.findMany({ where: { epc: { in: epcs } }, select: { epc: true, branchId: true } });
  const salah = tags.filter((t) => t.branchId && t.branchId !== dariId);
  if (salah.length) return `${salah.length} tag tercatat di cabang lain (${[...new Set(salah.map((t) => cab(t.branchId)))].join(", ")}): ${salah.map((t) => t.epc.slice(-6)).join(", ")}.`;
  const lain = await prisma.transferItem.findFirst({ where: { epcs: { hasSome: epcs }, transfer: { status: { in: ["DRAFT", "DIKIRIM"] }, ...(kecuali ? { id: { not: kecuali } } : {}) } }, select: { transfer: { select: { no: true } } } });
  return lain ? `Ada tag yang sedang ada di transfer ${lain.transfer.no}.` : null;
}

/** Buat transfer (draft) atau langsung kirim. mintaIds = permintaan barang yang dipenuhi transfer ini. */
export async function buatTransfer(input: { dariId: string; keId: string; catatan: string; items: BarisTrf[]; kirim: boolean; mintaIds?: string[]; dus?: number; kurir?: string; ongkir?: number }): Promise<{ ok: boolean; message: string; id?: string }> {
  const ctx = await requireWms();
  const epcOf = new Map<string, string[]>();
  for (const i of input.items) if (i.epcs?.length) epcOf.set(i.sku.toLowerCase(), [...(epcOf.get(i.sku.toLowerCase()) ?? []), ...i.epcs]);
  const items = gabungSku(input.items.filter((i) => i.sku.trim())).map((i) => ({ ...i, epcs: [...new Set((epcOf.get(i.sku.toLowerCase()) ?? []).map((e) => e.trim().toUpperCase()))] }));
  if (!input.dariId || !input.keId || input.dariId === input.keId) return { ok: false, message: "Pilih cabang asal dan tujuan yang berbeda." };
  if (!items.length) return { ok: false, message: "Belum ada barang." };
  if (items.some((i) => !Number.isInteger(i.qty) || i.qty < 1 || i.qty > 9999)) return { ok: false, message: "Jumlah harus angka bulat 1–9999." };
  const dus = Math.round(input.dus ?? 1);
  if (dus < 1 || dus > 50) return { ok: false, message: "Jumlah dus 1–50." };
  const ongkir = input.ongkir ? Math.round(input.ongkir) : null;
  if (ongkir != null && (ongkir < 0 || ongkir > 10_000_000)) return { ok: false, message: "Ongkir tidak masuk akal." };
  const tagErr = await cekTag(items.flatMap((i) => i.epcs), input.dariId);
  if (tagErr) return { ok: false, message: tagErr };
  let id = "";
  for (let coba = 0; coba < 3 && !id; coba++) {
    const no = await nomorBaru("TRF", (awal) => prisma.transfer.count({ where: { no: { startsWith: awal } } }));
    try {
      id = (
        await prisma.transfer.create({
          data: {
            no, dariId: input.dariId, keId: input.keId, catatan: input.catatan.trim() || null, dibuatBy: ctx.userId, dus, kurir: input.kurir?.trim().slice(0, 120) || null, ongkir,
            items: { create: items.map((i) => ({ sku: i.sku, nama: i.nama, qtyKirim: i.qty, epcs: i.epcs })) },
          },
        })
      ).id;
    } catch {
      /* nomor bentrok → ulang */
    }
  }
  if (!id) return { ok: false, message: "Gagal membuat nomor transfer, coba lagi." };
  if (input.mintaIds?.length) await prisma.permintaanBarang.updateMany({ where: { id: { in: input.mintaIds }, status: "DIMINTA", branchId: input.keId }, data: { transferId: id, diprosesBy: ctx.userId } });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_transfer_buat", entity: "Transfer", entityId: id, after: { ...input, items: items.map((i) => ({ sku: i.sku, qty: i.qty, tag: i.epcs.length })) } });
  if (input.kirim) {
    const r = await kirimInternal(id, ctx.userId);
    return { ...r, id };
  }
  revalidatePath("/wms/transfer");
  return { ok: true, message: "Draft transfer tersimpan.", id };
}

async function kirimInternal(id: string, userId: string): Promise<{ ok: boolean; message: string }> {
  const t0 = await prisma.transfer.findUnique({ where: { id }, include: { items: true } });
  if (!t0 || t0.status !== "DRAFT") return { ok: false, message: "Transfer sudah dikirim / dibatalkan." };
  const tagErr = await cekTag(t0.items.flatMap((i) => i.epcs), t0.dariId, id);
  if (tagErr) return { ok: false, message: tagErr };
  // status dikunci dulu supaya klik ganda tidak memotong stok dua kali
  const kunci = await prisma.transfer.updateMany({ where: { id, status: "DRAFT" }, data: { status: "DIKIRIM", dikirimBy: userId, dikirimAt: new Date() } });
  if (!kunci.count) return { ok: false, message: "Transfer sudah dikirim / dibatalkan." };
  const t = await prisma.transfer.findUniqueOrThrow({ where: { id }, include: { items: true } });
  const gagal: string[] = [];
  for (const i of t.items) {
    const r = await catatGerak({ sku: i.sku, nama: i.nama, branchId: t.dariId, jenis: "TRANSFER_KELUAR", qty: -i.qtyKirim, refType: "TRANSFER", refId: t.no, userId });
    if (!r.ok) gagal.push(i.nama);
  }
  const accErr = await keAccurate(id, "OUT");
  const accNo = (await prisma.transfer.findUnique({ where: { id }, select: { accOut: true } }))?.accOut;
  await prisma.permintaanBarang.updateMany({ where: { transferId: id, status: "DIMINTA" }, data: { status: "DIKIRIM" } });
  // WA: kepala cabang asal & tujuan (tombol Mengetahui), sales peminta.
  const cab = await namaCabang();
  const minta = await prisma.permintaanBarang.findMany({ where: { transferId: id }, select: { dibuatBy: true } });
  const pengirim = (await prisma.user.findUnique({ where: { id: userId }, select: { fullName: true } }))?.fullName ?? "-";
  const pcs = t.items.reduce((n, i) => n + i.qtyKirim, 0);
  const daftar = t.items.slice(0, 15).map((i) => `• ${i.nama} ×${i.qtyKirim}`).join("\n") + (t.items.length > 15 ? `\n… +${t.items.length - 15} barang` : "");
  const pesan = `🚚 ${t.no} dikirim ${cab(t.dariId)} → ${cab(t.keId)}\n${t.dus} dus · ${pcs} barang · oleh ${pengirim}${t.kurir ? ` · dibawa ${t.kurir}` : ""}\n${daftar}`;
  await kabar([...(await kepala(t.dariId)), ...(await kepala(t.keId))], `${pesan}\n\nTandai Mengetahui: ${BASE}/wms/transfer/${id}/tahu`);
  await kabar(await nomor({ ids: minta.map((m) => m.dibuatBy) }), `Barang yang kamu minta sedang dikirim:\n${pesan}`);
  lupakanKatalog();
  revalidatePath("/wms/transfer");
  revalidatePath("/wms/permintaan");
  revalidatePath("/wms/kartu-stok");
  const pesanGagal = [gagal.length ? `stok ${gagal.length} barang gagal dipotong di marketplace (${gagal.join(", ")}), ulangi dari Kartu Stok` : "", accErr ? `Accurate gagal: ${accErr}` : ""].filter(Boolean).join(". ");
  return { ok: !pesanGagal, message: pesanGagal ? `Terkirim, tapi ${pesanGagal}.` : `Transfer ${t.no} dikirim. Stok cabang asal dipotong, tercatat di Accurate (${accNo}). Cetak label QR untuk tiap dus.` };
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
  if (r.count) {
    await prisma.permintaanBarang.updateMany({ where: { transferId: id, status: "DIMINTA" }, data: { transferId: null } });
    await logActivity({ ...ctx, ip }, { action: "wms_transfer_batal", entity: "Transfer", entityId: id });
  }
  revalidatePath("/wms/transfer");
  return { ok: !!r.count, message: r.count ? "Transfer dibatalkan." : "Hanya draft yang bisa dibatalkan." };
}

/** Yang boleh membuka dus & menerima: tim WMS, atau staf cabang tujuan. */
async function bolehTerima(t: { keId: string }): Promise<AuthContext> {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some(can.manageWms) || ctx.branchId === t.keId);
  return ctx;
}

/** Scan QR dus pertama kali: catat pembuka + foto dus sebelum dibuka. */
export async function bukaDus(id: string, dus: number, foto: { base64: string; mime: string }): Promise<{ ok: boolean; message: string }> {
  const t = await prisma.transfer.findUnique({ where: { id } });
  if (!t) return { ok: false, message: "Transfer tidak ditemukan." };
  const ctx = await bolehTerima(t);
  if (t.status !== "DIKIRIM") return { ok: false, message: "Transfer ini tidak sedang dalam perjalanan." };
  if (!Number.isInteger(dus) || dus < 1 || dus > t.dus) return { ok: false, message: "Nomor dus tidak valid." };
  const lalu = (t.dibuka as { dus: number }[] | null) ?? [];
  if (lalu.some((d) => d.dus === dus)) return { ok: true, message: "Dus ini sudah tercatat dibuka." };
  if (!/^image\/(jpeg|png|webp)$/.test(foto.mime)) return { ok: false, message: "Foto harus JPG/PNG/WEBP." };
  const buf = Buffer.from(foto.base64, "base64");
  if (!buf.length || buf.length > 8 * 1024 * 1024) return { ok: false, message: "Foto kosong atau lebih dari 8 MB." };
  const key = `transfer/${t.no}-dus${dus}-${Date.now()}.${foto.mime.split("/")[1]}`;
  await putObject(key, buf, foto.mime);
  const baru = [...lalu, { dus, by: ctx.userId, at: new Date().toISOString(), foto: key }];
  await prisma.transfer.update({ where: { id }, data: { dibuka: baru } });
  const cab = await namaCabang();
  const siapa = (await prisma.user.findUnique({ where: { id: ctx.userId }, select: { fullName: true } }))?.fullName ?? "-";
  await kabar(await timWms(), `📦 Dus ${dus}/${t.dus} ${t.no} dibuka di ${cab(t.keId)} oleh ${siapa}.\n${BASE}/wms/transfer/${id}`);
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_transfer_buka_dus", entity: "Transfer", entityId: id, after: { dus, foto: key } });
  revalidatePath(`/wms/transfer/${id}`);
  return { ok: true, message: `Dus ${dus} tercatat dibuka. Sekarang cek isinya.` };
}

/** Terima di cabang tujuan: qty diterima per baris → stok tujuan + (TRANSFER_MASUK), tag RFID pindah cabang, Accurate TRANSFER_IN. Selisih → WA Boss & kepala cabang. */
export async function terimaTransfer(id: string, terima: Record<string, number>, epcsTerima: string[] = []) {
  const t0 = await prisma.transfer.findUnique({ where: { id }, include: { items: true } });
  if (!t0) return { ok: false, message: "Transfer tidak ditemukan." };
  const ctx = await bolehTerima(t0);
  if (t0.status !== "DIKIRIM") return { ok: false, message: "Transfer ini tidak sedang menunggu diterima." };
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
  // Tag pindah cabang: yang di-scan saat terima + semua tag kirim untuk barang yang diterima lengkap.
  const pindah = new Set(epcsTerima.map((e) => e.trim().toUpperCase()).filter(Boolean));
  for (const i of items) if (i.qtyTerima >= i.qtyKirim) i.epcs.forEach((e) => pindah.add(e));
  if (pindah.size) await prisma.rfidTag.updateMany({ where: { epc: { in: [...pindah] } }, data: { branchId: t0.keId } });
  const accErr = await keAccurate(id, "IN");
  await prisma.permintaanBarang.updateMany({ where: { transferId: id, status: "DIKIRIM" }, data: { status: "DITERIMA" } });

  const cab = await namaCabang();
  const arah = `${cab(t0.dariId)} → ${cab(t0.keId)}`;
  const siapa = (await prisma.user.findUnique({ where: { id: ctx.userId }, select: { fullName: true } }))?.fullName ?? "-";
  const link = `${BASE}/wms/transfer/${id}`;
  const kepalaDua = [...(await kepala(t0.dariId)), ...(await kepala(t0.keId))];
  if (status === "SELISIH") {
    const beda = items.filter((i) => i.qtyKirim !== i.qtyTerima).map((i) => `${i.nama}: kirim ${i.qtyKirim}, terima ${i.qtyTerima}`).join("\n");
    const n = { type: "wms_transfer_selisih", title: `Transfer ${t0.no} selisih`, body: beda.slice(0, 900), link: `/wms/transfer/${id}` };
    await Promise.all([notifyBosses(n), notifyRole("WMS", n)]).catch(() => {});
    await kabar([...(await bos()), ...kepalaDua, ...(await timWms())], `⚠️ ${t0.no} (${arah}) diterima SELISIH oleh ${siapa}:\n${beda.slice(0, 900)}\nCek foto & putuskan: ${link}`);
  } else {
    await kabar([...kepalaDua, ...(await timWms())], `✅ ${t0.no} (${arah}) diterima lengkap oleh ${siapa}. Stok sudah masuk ${cab(t0.keId)}.\nTandai Mengetahui: ${link}/tahu`);
  }
  // Sales peminta: barangnya sampai; yang ada pembeli menunggu disebut namanya.
  for (const p of await prisma.permintaanBarang.findMany({ where: { transferId: id, status: "DITERIMA" } })) {
    const to = await nomor({ ids: [p.dibuatBy] });
    await kabar(to, p.pembeli ? `📦 ${p.nama} ×${p.qty} untuk ${p.pembeli}${p.pembeliHp ? ` (${p.pembeliHp})` : ""} sudah sampai di ${cab(t0.keId)}. Simpan untuk pembeli & kabari dia.` : `📦 ${p.nama} ×${p.qty} yang kamu minta sudah sampai di ${cab(t0.keId)}.`);
  }
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_transfer_terima", entity: "Transfer", entityId: id, after: { status, terima, tag: pindah.size } });
  lupakanKatalog();
  revalidatePath("/wms/transfer");
  revalidatePath(`/wms/transfer/${id}`);
  revalidatePath("/wms/permintaan");
  return {
    ok: !gagal.length && !accErr,
    message: `${status === "SELISIH" ? "Diterima dengan SELISIH — Boss & kepala cabang diberi tahu." : "Diterima lengkap."}${gagal.length ? ` Stok ${gagal.length} barang gagal ditambah di marketplace, ulangi dari Kartu Stok.` : ""}${accErr ? ` Accurate gagal: ${accErr}` : ""}`,
  };
}

/** Kepala cabang (atau Boss/Admin sebagai pengganti) tap "Mengetahui". Sisi asal setelah dikirim, sisi tujuan setelah diterima. */
export async function tahuTransfer(id: string): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireAuth();
  const t = await prisma.transfer.findUnique({ where: { id } });
  if (!t) return { ok: false, message: "Transfer tidak ditemukan." };
  const pengganti = ctx.allRoles.some((r) => r === "BOSS" || r === "ADMIN");
  const kepalaDi = (b: string) => ctx.allRoles.includes("HEAD_BRANCH") && ctx.branchId === b;
  const data: Record<string, unknown> = {};
  if (t.dikirimAt && !t.tahuAsalAt && (kepalaDi(t.dariId) || pengganti)) Object.assign(data, { tahuAsalBy: ctx.userId, tahuAsalAt: new Date() });
  if (t.diterimaAt && !t.tahuKeAt && (kepalaDi(t.keId) || pengganti)) Object.assign(data, { tahuKeBy: ctx.userId, tahuKeAt: new Date() });
  if (!Object.keys(data).length) return { ok: false, message: t.tahuAsalAt && (t.tahuKeAt || !t.diterimaAt) ? "Sudah ditandai." : "Hanya kepala cabang asal/tujuan (atau Boss/Admin) yang bisa menandai." };
  await prisma.transfer.update({ where: { id }, data });
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_transfer_tahu", entity: "Transfer", entityId: id, after: JSON.parse(JSON.stringify(data)) });
  revalidatePath(`/wms/transfer/${id}`);
  return { ok: true, message: "Tercatat: Anda mengetahui transfer ini." };
}

/** Ulangi catat ke Accurate (bila gagal saat kirim / terima). */
export async function ulangAccurateTransfer(id: string): Promise<{ ok: boolean; message: string }> {
  await requireWms();
  const t = await prisma.transfer.findUnique({ where: { id } });
  if (!t || t.status === "DRAFT" || t.status === "BATAL") return { ok: false, message: "Transfer belum dikirim." };
  const err = (await keAccurate(id, "OUT")) ?? (t.diterimaAt ? await keAccurate(id, "IN") : null);
  revalidatePath(`/wms/transfer/${id}`);
  return { ok: !err, message: err ?? "Tercatat di Accurate." };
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
  void terapkanOpname(id, ctx.userId).catch(() => {});
  await logActivity({ ...ctx, ip }, { action: "wms_opname_setuju", entity: "Opname", entityId: id });
  revalidatePath(`/wms/opname/${id}`);
  return { ok: true, message: "Disetujui. Stok sedang disesuaikan ke Shopee & Tokopedia di latar belakang — lihat progres di halaman ini." };
}

/** Boss/Admin: lanjutkan penerapan opname yang terhenti (hanya barang yang belum diterapkan). */
export async function lanjutkanOpname(id: string) {
  const ctx = await requireWms();
  if (!ctx.allRoles.some((r) => r === "BOSS" || r === "ADMIN")) return { ok: false, message: "Hanya Boss/Admin." };
  if (opnameJalan(id)) return { ok: true, message: "Masih berjalan." };
  void terapkanOpname(id, ctx.userId).catch(() => {});
  return { ok: true, message: "Dilanjutkan di latar belakang." };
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
export async function simpanDok(input: DokInput): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireWms();
  const r = await simpanDokDb(input, ctx.userId);
  if (!r.no) return r;
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_dok", entity: "WmsDok", entityId: r.no, after: input });
  lupakanKatalog();
  revalidatePath("/wms/kartu-stok");
  revalidatePath("/wms/terima");
  revalidatePath("/wms/retur");
  return r;
}

// --- Impor stok awal dari Accurate (sekali, saat pindah dari Accurate) ---
/** Barang (sku ↔ stok Accurate per cabang) → baris opname impor yang menunggu persetujuan, per cabang. Hanya yang selisih. */
async function masukOpnameImpor(userId: string, pasang: { sku: string; qty: Record<string, number> }[]) {
  const { toko, byKey } = await katalogWms();
  const ringkas: string[] = [];
  for (const t of toko.filter((x) => x.keys.length)) {
    const data = pasang.flatMap(({ sku, qty }) => {
      const i = byKey.get(sku);
      if (!i) return [];
      const sistem = i.stocks.filter((x) => x.branchId === t.id).reduce((n, x) => n + x.stock, 0);
      // ponytail: qty pecahan (senar per meter ,5) dibulatkan — opname pakai bilangan bulat.
      const fisik = Math.round(qty[t.id] ?? 0);
      return fisik === sistem ? [] : [{ sku: i.sku, nama: i.variant && !i.name.includes(i.variant) ? `${i.name} · ${i.variant}` : i.name, harga: Math.round(i.price), sistem, fisik, dihitung: true }];
    });
    if (!data.length) continue;
    let o = await prisma.opname.findFirst({ where: { branchId: t.id, status: "MENUNGGU", catatan: "Impor stok Accurate" }, orderBy: { createdAt: "desc" } });
    if (!o) {
      const no = await nomorBaru("OPN", (awal) => prisma.opname.count({ where: { no: { startsWith: awal } } }));
      o = await prisma.opname.create({ data: { no, branchId: t.id, cakupan: "SEBAGIAN", status: "MENUNGGU", diajukanAt: new Date(), catatan: "Impor stok Accurate", dibuatBy: userId } });
    }
    for (const d of data) await prisma.opnameItem.upsert({ where: { opnameId_sku: { opnameId: o.id, sku: d.sku } }, create: { ...d, opnameId: o.id }, update: { sistem: d.sistem, fisik: d.fisik, dihitung: true } });
    ringkas.push(`${t.label}: ${data.length} SKU selisih (${o.no})`);
  }
  return ringkas;
}

/** Ekspor "Barang & Jasa → Ekspor ke Excel (Dengan saldo)" → opname per cabang (hanya barang yang selisih), langsung menunggu
 *  persetujuan Boss/Admin. Pasangan nama yang ragu → halaman Cek Pasangan. Barang yang tidak cocok tidak disentuh. */
export async function imporStokAccurate(form: FormData): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireWms();
  if (!ctx.allRoles.some((r) => r === "BOSS" || r === "ADMIN")) return { ok: false, message: "Hanya Boss/Admin." };
  const files = form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { ok: false, message: "Pilih file .xlsx ekspor Barang & Jasa (Dengan saldo)." };
  const baris: StokAcc[] = [];
  for (const f of files) {
    const rows = await bacaXlsx(f);
    const b = rows ? bacaStok(rows) : [];
    if (!b.length) return { ok: false, message: `${f.name}: bukan ekspor "Dengan saldo" (kolom Gudang Saldo Awal tidak ada).` };
    baris.push(...b);
  }
  const [{ toko, items }, hpp, lama] = await Promise.all([katalogWms(), prisma.akHpp.findMany({ where: { status: "OK" }, select: { sku: true, kodeAcc: true } }), bacaStokAccurate()]);
  const cabang = toko.filter((t) => t.keys.length);
  // Kode Accurate → SKU Hub, satu lawan satu (stok tidak boleh terhitung dua kali):
  // pasangan yang sudah dikonfirmasi → barcode → pasangan HPP → kode = SKU → nama (yakin saja; ragu → Cek Pasangan).
  const acc = new Map(baris.map((b) => [b.kode, b]));
  const hub = new Map(items.filter((i) => !i.sku.startsWith("JASA-")).map((i) => [i.key, i]));
  const peta = new Map<string, string>(); // kode → sku
  const dipakai = new Set<string>();
  const pasang = (kode: string, sku: string | undefined) => {
    if (!sku || peta.has(kode) || dipakai.has(sku) || !hub.has(sku) || !acc.has(kode)) return;
    peta.set(kode, sku);
    dipakai.add(sku);
  };
  for (const p of lama?.pasangan ?? []) if (p.status === "OK") pasang(p.kode, p.sku);
  for (const a of acc.values()) pasang(a.kode, a.upc.toLowerCase());
  for (const h of hpp) pasang(h.kodeAcc, h.sku);
  for (const a of acc.values()) pasang(a.kode, a.kode.toLowerCase());
  const idx = siapkan([...acc.values()].filter((a) => !peta.has(a.kode)).map((a) => ({ kode: a.kode, nama: a.nama, hpp: 0 })));
  const ragu = new Map<string, Pasangan>();
  const salah = new Set((lama?.pasangan ?? []).filter((p) => p.status === "SALAH").map((p) => `${p.kode}|${p.sku}`));
  for (const i of hub.values()) {
    if (dipakai.has(i.key)) continue;
    const c = cocokkan({ sku: i.key, nama: i.name, varian: i.variant }, idx);
    if (!c) continue;
    if (!c.ragu) pasang(c.acc.kode, i.key);
    else if (!salah.has(`${c.acc.kode}|${i.key}`) && (ragu.get(`${c.acc.kode}|${i.key}`)?.skor ?? 0) < c.skor)
      ragu.set(`${c.acc.kode}|${i.key}`, { kode: c.acc.kode, acc: c.acc.nama, sku: i.key, hub: c.hub, skor: c.skor, status: "CEK" });
  }
  // Stok Accurate per kode per cabang (FOC / Transit diabaikan).
  const qty: Record<string, Record<string, number>> = {};
  for (const b of baris) {
    const br = b.gudang && cabangDari(b.gudang, cabang);
    if (!br || !b.qty) continue;
    (qty[b.kode] ??= {})[br] = (qty[b.kode][br] ?? 0) + b.qty;
  }
  const cek = [...ragu.values()].filter((p) => !peta.has(p.kode) && !dipakai.has(p.sku));
  await simpanStokAccurate({ per: new Date().toISOString(), qty, pasangan: [...(lama?.pasangan ?? []).filter((p) => p.status !== "CEK"), ...cek] });
  const ringkas = await masukOpnameImpor(ctx.userId, [...peta].map(([kode, sku]) => ({ sku, qty: qty[kode] ?? {} })));
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_impor_stok_accurate", entity: "Opname", entityId: "accurate", after: { baris: baris.length, cocok: peta.size, barangAccurate: acc.size, cek: cek.length, ringkas } });
  revalidatePath("/wms/opname");
  return {
    ok: true,
    message: `${acc.size} barang Accurate, ${peta.size} cocok ke SKU Hub, ${cek.length} pasangan ragu → Cek Pasangan. ${ringkas.length ? ringkas.join(" · ") : "Tidak ada selisih."} Stok baru berubah setelah opname disetujui.`,
  };
}

/** Cek Pasangan: Benar → stok Accurate barang itu masuk opname impor cabang; Salah → tidak ditanya lagi. */
export async function putusPasangan(kode: string, sku: string, benar: boolean): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireWms();
  const s = await bacaStokAccurate();
  const p = s?.pasangan.find((x) => x.kode === kode && x.sku === sku && x.status === "CEK");
  if (!s || !p) return { ok: false, message: "Pasangan sudah diputuskan." };
  p.status = benar ? "OK" : "SALAH";
  // Satu lawan satu: kode / SKU yang sudah dipasang tidak ditawarkan lagi.
  if (benar) s.pasangan = s.pasangan.filter((x) => x === p || x.status !== "CEK" || (x.kode !== kode && x.sku !== sku));
  await simpanStokAccurate(s);
  const ringkas = benar ? await masukOpnameImpor(ctx.userId, [{ sku, qty: s.qty[kode] ?? {} }]) : [];
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_pasangan_accurate", entity: "AkSetting", entityId: KUNCI_STOK, after: { kode, sku, benar } });
  revalidatePath("/wms/opname/pasangan");
  return { ok: true, message: benar ? (ringkas.length ? `Masuk opname: ${ringkas.join(" · ")}` : "Benar — stok sudah sama, tidak perlu diubah.") : "Ditandai salah." };
}

/** Cek Pasangan massal: semua pasangan ragu dengan kemiripan ≥ batas dianggap Benar (urut skor tertinggi, satu lawan satu). */
export async function benarkanMassal(batas: number): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireWms();
  if (!ctx.allRoles.some((r) => r === "BOSS" || r === "ADMIN")) return { ok: false, message: "Hanya Boss/Admin." };
  const s = await bacaStokAccurate();
  if (!s) return { ok: false, message: "Belum ada impor stok." };
  const kode = new Set(s.pasangan.filter((p) => p.status === "OK").map((p) => p.kode));
  const sku = new Set(s.pasangan.filter((p) => p.status === "OK").map((p) => p.sku));
  const dipilih: Pasangan[] = [];
  for (const p of s.pasangan.filter((x) => x.status === "CEK" && x.skor >= batas).sort((a, b) => b.skor - a.skor)) {
    if (kode.has(p.kode) || sku.has(p.sku)) continue;
    p.status = "OK";
    kode.add(p.kode);
    sku.add(p.sku);
    dipilih.push(p);
  }
  // Pasangan lain yang memakai kode / SKU yang sudah dipasang tidak ditawarkan lagi.
  s.pasangan = s.pasangan.filter((x) => x.status !== "CEK" || (!kode.has(x.kode) && !sku.has(x.sku)));
  await simpanStokAccurate(s);
  const ringkas = await masukOpnameImpor(ctx.userId, dipilih.map((p) => ({ sku: p.sku, qty: s.qty[p.kode] ?? {} })));
  const { ip } = await clientMeta();
  await logActivity({ ...ctx, ip }, { action: "wms_pasangan_massal", entity: "AkSetting", entityId: KUNCI_STOK, after: { batas, n: dipilih.length } });
  revalidatePath("/wms/opname/pasangan");
  return { ok: true, message: `${dipilih.length} pasangan ≥${Math.round(batas * 100)}% ditandai Benar. ${ringkas.length ? `Masuk opname: ${ringkas.join(" · ")}` : "Stoknya sudah sama."}` };
}

/** Boss/Admin: aktifkan stok Hub (sekali). */
export async function mulaiStokHubAksi() {
  const ctx = await requireWms();
  if (!ctx.allRoles.some((r) => r === "BOSS" || r === "ADMIN")) return { ok: false, message: "Hanya Boss/Admin." };
  const { hubMulai, mulaiStokHub } = await import("@/server/stok-hub");
  if (await hubMulai()) return { ok: false, message: "Stok Hub sudah aktif." };
  const { ip } = await clientMeta();
  // Tarik ulang produk Shopee & Tokopedia bisa beberapa menit → latar belakang.
  void mulaiStokHub()
    .then((r) => logActivity({ ...ctx, ip }, { action: "stok_hub_mulai", entity: "StokCabang", entityId: "semua", after: r }))
    .catch((e) => console.error("[stok hub] mulai", e));
  return { ok: true, message: "Sedang menyiapkan stok Hub (tarik stok terbaru Shopee & Tokopedia, 1–5 menit). Muat ulang halaman ini nanti." };
}

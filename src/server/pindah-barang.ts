// Pindah barang antar cabang: kabar WA (GOWA), Pemindahan Barang Accurate, pengingat.
import type { RoleCode } from "@/generated/prisma";
import { prisma } from "@/server/db";
import { sendGowa } from "@/server/wa";
import { tokoGudang } from "@/server/pos-catalog";
import { pemindahanAccurate } from "@/server/produk-accurate";

export const BASE = (process.env.APP_URL || "https://tirtonichub.com").replace(/\/$/, "");
export const TIM_WMS: RoleCode[] = ["WMS", "STOCK_ROOM"];

/** Nomor WA user aktif berdasarkan peran (opsional cabang) dan/atau id. */
export async function nomor(q: { roles?: RoleCode[]; branchId?: string | null; ids?: (string | null | undefined)[] }): Promise<string[]> {
  const or = [];
  if (q.roles?.length) or.push({ roles: { some: { role: { code: { in: q.roles } } } }, ...(q.branchId ? { branchId: q.branchId } : {}) });
  const ids = (q.ids ?? []).filter((x): x is string => !!x);
  if (ids.length) or.push({ id: { in: ids } });
  if (!or.length) return [];
  const us = await prisma.user.findMany({ where: { isActive: true, OR: or }, select: { waNumber: true } });
  return [...new Set(us.map((u) => u.waNumber).filter(Boolean))];
}

/** Kirim WA ke banyak nomor; gagal diam (aksi utama tetap jalan). */
export async function kabar(phones: string[], pesan: string) {
  await Promise.all([...new Set(phones)].map((p) => sendGowa(p, pesan).catch(() => false)));
}

export const bos = () => nomor({ roles: ["BOSS"] });
/** Kepala cabang; cabang tanpa kepala cabang (mis. Semarang) → Boss sebagai pengganti. */
export async function kepala(branchId: string) {
  const k = await nomor({ roles: ["HEAD_BRANCH"], branchId });
  return k.length ? k : bos();
}
export const timWms = () => nomor({ roles: TIM_WMS });

export async function namaCabang() {
  const toko = await tokoGudang();
  return (id: string | null | undefined) => toko.find((t) => t.id === id)?.label ?? "?";
}

/** SKU Hub → Kode Barang Accurate (barcode = SKU, atau Kode Barang bila belum ada barcode). */
async function kodeAccurate(skus: string[]) {
  const rows = await prisma.produkAccurate.findMany({ where: { aktif: true, OR: [{ upc: { in: skus } }, { no: { in: skus } }] }, select: { no: true, upc: true } });
  const m = new Map<string, string>();
  for (const r of rows) { m.set(r.no, r.no); if (r.upc) m.set(r.upc, r.no); }
  return m;
}

/** Catat transfer ke Accurate. OUT saat dikirim (qty kirim), IN saat diterima (qty terima). Error disimpan di accError. */
export async function keAccurate(id: string, jenis: "OUT" | "IN"): Promise<string | null> {
  const t = await prisma.transfer.findUniqueOrThrow({ where: { id }, include: { items: true } });
  if (jenis === "OUT" ? t.accOut : t.accIn) return null;
  if (jenis === "IN" && !t.accOut) return "Pemindahan keluar belum tercatat di Accurate.";
  const cab = await namaCabang();
  const kode = await kodeAccurate(t.items.map((i) => i.sku));
  const tanpa = t.items.filter((i) => !kode.has(i.sku)).map((i) => i.nama);
  const items = t.items.map((i) => ({ no: kode.get(i.sku) ?? "", qty: jenis === "OUT" ? i.qtyKirim : (i.qtyTerima ?? 0) })).filter((x) => x.no && x.qty > 0);
  try {
    if (tanpa.length) throw new Error(`Barang tidak ada di Accurate: ${tanpa.join(", ")}`);
    const [asal, ke] = [`Gudang ${cab(t.dariId)}`, `Gudang ${cab(t.keId)}`];
    const no = items.length
      ? await pemindahanAccurate({ jenis: jenis === "OUT" ? "TRANSFER_OUT" : "TRANSFER_IN", gudang: jenis === "OUT" ? asal : ke, gudangRef: jenis === "OUT" ? ke : asal, dariNo: jenis === "IN" ? t.accOut! : undefined, ket: `Tirtonichub ${t.no}`, items })
      : "-";
    await prisma.transfer.update({ where: { id }, data: jenis === "OUT" ? { accOut: no, accError: null } : { accIn: no, accError: null } });
    return null;
  } catch (e) {
    const msg = `${jenis === "OUT" ? "Kirim" : "Terima"}: ${e instanceof Error ? e.message : "gagal"}`.slice(0, 400);
    await prisma.transfer.update({ where: { id }, data: { accError: msg } });
    return msg;
  }
}

const jam = (n: number) => new Date(Date.now() - n * 3600_000);

/** Tiap 2 jam: ringkasan permintaan ke tim WMS + pengingat "Mengetahui" & barang lama di jalan. */
export async function pindahTick() {
  try {
    const cab = await namaCabang();
    // 1) Ringkasan permintaan biasa (yang pembeli menunggu sudah dikabari langsung).
    const baru = await prisma.permintaanBarang.findMany({ where: { status: "DIMINTA", kabarAt: null } });
    if (baru.length) {
      const per = new Map<string, number>();
      for (const p of baru) per.set(cab(p.branchId), (per.get(cab(p.branchId)) ?? 0) + 1);
      await kabar(await timWms(), `📦 ${baru.length} permintaan barang baru: ${[...per].map(([c, n]) => `${c} ${n}`).join(", ")}\n${BASE}/wms/permintaan`);
      await prisma.permintaanBarang.updateMany({ where: { id: { in: baru.map((p) => p.id) } }, data: { kabarAt: new Date() } });
    }
    // 2) Pengingat transfer.
    const list = await prisma.transfer.findMany({ where: { status: { in: ["DIKIRIM", "DITERIMA", "SELISIH"] }, createdAt: { gte: jam(24 * 30) } } });
    for (const t of list) {
      const kirim: { key: string; to: () => Promise<string[]>; pesan: string }[] = [];
      const link = `${BASE}/wms/transfer/${t.id}`;
      if (t.status === "DIKIRIM" && t.dikirimAt && t.dikirimAt < jam(72)) kirim.push({ key: "jalan3", to: async () => [...(await kepala(t.dariId)), ...(await kepala(t.keId)), ...(await bos())], pesan: `⏰ ${t.no} (${cab(t.dariId)} → ${cab(t.keId)}) sudah 3 hari di jalan, belum diterima.\n${link}` });
      if (t.dikirimAt && !t.tahuAsalAt) {
        if (t.dikirimAt < jam(24)) kirim.push({ key: "asal24", to: () => kepala(t.dariId), pesan: `Pengingat: ${t.no} belum Anda tandai "Mengetahui" (kepala cabang ${cab(t.dariId)}).\n${link}` });
        if (t.dikirimAt < jam(48)) kirim.push({ key: "asal48", to: bos, pesan: `${t.no}: kepala cabang ${cab(t.dariId)} belum menandai "Mengetahui" 2 hari.\n${link}` });
      }
      if (t.diterimaAt && !t.tahuKeAt) {
        if (t.diterimaAt < jam(24)) kirim.push({ key: "ke24", to: () => kepala(t.keId), pesan: `Pengingat: ${t.no} belum Anda tandai "Mengetahui" (kepala cabang ${cab(t.keId)}).\n${link}` });
        if (t.diterimaAt < jam(48)) kirim.push({ key: "ke48", to: bos, pesan: `${t.no}: kepala cabang ${cab(t.keId)} belum menandai "Mengetahui" 2 hari.\n${link}` });
      }
      const belum = kirim.filter((k) => !t.ingat.includes(k.key));
      for (const k of belum) await kabar(await k.to(), k.pesan);
      if (belum.length) await prisma.transfer.update({ where: { id: t.id }, data: { ingat: { push: belum.map((k) => k.key) } } });
    }
  } catch (e) {
    console.error("pindahTick", e);
  }
}

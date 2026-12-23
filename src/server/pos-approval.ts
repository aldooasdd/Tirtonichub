// Persetujuan kasir lewat WA (GOWA_URL, nomor berita/OTP):
//   DISKON > 5% → Owner (POS_DISKON_WA, kosong = KEAMANAN_WA)
//   RETUR       → semua user Stockroom aktif (nomor WA di HR)
//   LACI        → Owner (sama dengan DISKON): kasir minta buka laci dari menu POS, laci terbuka setelah disetujui
// Penyetuju balas "setuju" / "tolak" → webhook GOWA ?akun=otp → balasanWa(). Cadangan: tombol di /cabang/kontrol-kasir.
import { prisma } from "@/server/db";
import { sendGowa } from "@/server/wa";
import { notifyBosses, notifyRole } from "@/server/notify";
import { simpanDokDb } from "@/server/wms";
import { qtyStok } from "@/server/pos-stock";
import { keputusanWa, normPhone } from "@/lib/pos-rules";
import type { Prisma } from "@/generated/prisma";

export type Kind = "DISKON" | "RETUR" | "LACI";
export type ReturLine = { sku: string; name: string; price: number; qty: number; epcs: string[] };
export type ReturData = { notaNo: string; lines: ReturLine[]; alasan: string; refund: number; method: string };
export type DiskonData = { pct: number; reason: string; subtotal: number; rp?: number }; // rp = potongan harga khusus
export type LaciData = { alasan: string };

const BERLAKU_MS = 30 * 60_000; // permintaan kedaluwarsa 30 menit
const rp = (n: number) => "Rp" + n.toLocaleString("id-ID");

async function nomorPenyetuju(kind: Kind): Promise<string[]> {
  if (kind !== "RETUR")
    return (process.env.POS_DISKON_WA || process.env.KEAMANAN_WA || "").split(",").map((s) => normPhone(s)).filter((s): s is string => !!s);
  const us = await prisma.user.findMany({ where: { isActive: true, roles: { some: { role: { code: "STOCK_ROOM" } } } }, select: { waNumber: true } });
  return [...new Set(us.map((u) => normPhone(u.waNumber)).filter((s): s is string => !!s))];
}

export async function mintaSetuju(kind: Kind, branchId: string, cashierId: string, data: DiskonData | ReturData | LaciData, pesan: string) {
  const phones = await nomorPenyetuju(kind);
  if (!phones.length) return { error: kind !== "RETUR" ? "Nomor WA Owner belum diatur (POS_DISKON_WA / KEAMANAN_WA)." : "Belum ada user Stockroom dengan nomor WA di HR." };
  const a = await prisma.posApproval.create({ data: { kind, branchId, cashierId, phones, data: data as Prisma.InputJsonValue } });
  const teks = `${pesan}\n\nBalas *setuju* atau *tolak* (berlaku 30 menit).`;
  let terkirim = 0;
  for (const p of phones) if (await sendGowa(p, teks).catch(() => false)) terkirim++;
  const n = { type: "pos_setuju", title: pesan.split("\n")[0], link: "/cabang/kontrol-kasir" };
  if (kind !== "RETUR") await notifyBosses(n);
  else await notifyRole("STOCK_ROOM", n);
  return { id: a.id, terkirim };
}

/** Putuskan 1 permintaan (sekali saja). RETUR disetujui → stok & stiker RFID dikembalikan. */
export async function putuskan(id: string, status: "SETUJU" | "TOLAK", by: { phone?: string; userId?: string }) {
  const r = await prisma.posApproval.updateMany({
    where: { id, status: "MENUNGGU", createdAt: { gt: new Date(Date.now() - BERLAKU_MS) } },
    data: { status, byPhone: by.phone ?? null, byUserId: by.userId ?? null, decidedAt: new Date() },
  });
  if (!r.count) return { ok: false, message: "Permintaan sudah diputuskan atau kedaluwarsa." };
  const a = await prisma.posApproval.findUniqueOrThrow({ where: { id } });
  if (a.kind === "RETUR" && status === "SETUJU") return terapkanRetur(a.id, a.branchId, a.data as ReturData, by.userId ?? null);
  return { ok: true, message: status === "SETUJU" ? "Disetujui." : "Ditolak." };
}

async function terapkanRetur(id: string, branchId: string, d: ReturData, userId: string | null) {
  // Stiker RFID barang retur ditulis lagi ke SKU-nya (saat terjual stiker dilepas).
  for (const l of d.lines)
    for (const epc of l.epcs)
      await prisma.rfidTag.upsert({ where: { epc }, create: { epc, sku: l.sku, branchId, userId }, update: { sku: l.sku, branchId, userId } });
  // Senar 0,5: retur ½ jadi qty stok (½ + sisa ½ = 1 utuh; tanpa sisa → jadi sisa ½, stok tetap).
  const items = [];
  for (const l of d.lines) {
    const qty = await qtyStok(l.sku, branchId, l.qty, "retur");
    if (qty > 0) items.push({ sku: l.sku, nama: l.name, qty, rusak: 0 });
  }
  if (!items.length) return { ok: true, message: "Retur disetujui (sisa ½ senar dicatat, stok tidak berubah)." };
  const r = await simpanDokDb(
    { jenis: "RETUR_JUAL", branchId, pihak: "Pembeli (kasir)", ref: d.notaNo, catatan: `${d.alasan} · refund ${d.method} ${rp(d.refund)} · ${id}`, items },
    userId,
  );
  return { ok: true, message: `Retur disetujui. ${r.message}` };
}

/** Balasan WA ke nomor berita/OTP. Hanya nomor yang terdaftar di permintaan yang dihitung; yang terbaru dulu. */
export async function balasanWa(phone: string, text: string): Promise<boolean> {
  const k = keputusanWa(text);
  const p = normPhone(phone);
  if (!k || !p) return false;
  const a = await prisma.posApproval.findFirst({
    where: { status: "MENUNGGU", phones: { has: p }, createdAt: { gt: new Date(Date.now() - BERLAKU_MS) } },
    orderBy: { createdAt: "desc" },
  });
  if (!a) return false;
  const r = await putuskan(a.id, k, { phone: p });
  await sendGowa(p, r.ok ? `✓ ${k === "SETUJU" ? "Disetujui" : "Ditolak"}: ${({ DISKON: "diskon", RETUR: "retur", LACI: "buka laci" } as Record<string, string>)[a.kind] ?? a.kind} kasir. ${r.message}` : r.message).catch(() => false);
  return true;
}

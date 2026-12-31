// Nota pesanan online (Shopee/Tokopedia/website) dicetak di POS cabang penyiap.
// Alur: notifikasi pertama pesanan di grup WA online order → admin reply "jogja"/"solo"/"semarang"
// → MarketplaceOrder.branchId diisi → tombol "Nota online" di POS cabang itu.
// Pesan grup ↔ pesanan dicatat di PushLog: "grupmsg:<id pesan GOWA>:<platform>:<orderSn>".
import { prisma } from "@/server/db";
import { gowaText, toJid } from "@/server/wa";
import { SHIFTS, isShiftCode } from "@/lib/shift";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- payload webhook GOWA (beda antar versi)

/** Catat id pesan notifikasi grup supaya reply admin bisa dicocokkan ke pesanan. */
export async function catatPesanGrup(id: string | null, platform: string, orderSn: string) {
  if (!id || id === "ok") return;
  await prisma.pushLog.create({ data: { key: `grupmsg:${id}:${platform}:${orderSn}` } }).catch(() => null);
}

/** Webhook GOWA → reply di grup: { chat, rep (id pesan yang di-reply), text }. null = bukan reply grup. */
export function parseReplyGrup(p: Any): { chat: string; rep: string; text: string; id?: string } | null {
  if (p?.event && p.event !== "message") return null;
  const x: Any = p?.payload ?? p;
  // format lama: from = "628…@s.whatsapp.net in 1203…@g.us"; from_me tidak disaring (admin bisa reply dari nomor yang sama)
  const chat = String(x.chat_id ?? x.from ?? "").match(/[\w.-]+@g\.us/)?.[0];
  if (!chat) return null;
  const rep = x.message?.replied_id ?? x.replied_id ?? x.replied_to_id ?? x.quoted_message_id ?? x.context?.quoted_message_id;
  const text = String(x.message?.text ?? x.body ?? (typeof x.text === "string" ? x.text : "")).trim();
  const id = x.message?.id ?? x.id;
  return rep && text ? { chat, rep: String(rep), text, ...(id ? { id: String(id) } : {}) } : null;
}

/** Balasan admin ("jogja", "dari jogja", "Jogja ya") → cabang yang kata kuncinya ada di teks (tepat satu). */
export function cocokCabang<B extends { name: string }>(text: string, branches: B[]): B | null {
  const norm = (t: string) => t.toLowerCase().replace(/yogyakarta|jogjakarta|yogya|jogya/g, "jogja").replace(/[^a-z ]/g, " ");
  const kata = norm(text).split(/\s+/).filter(Boolean);
  if (!kata.length || kata.length > 5) return null;
  const kunci = (n: string) => norm(n).replace(/\b(tirtonic|tennis|store|cabang)\b/g, " ").split(/\s+/).filter(Boolean);
  const hit = branches.filter((b) => { const k = kunci(b.name); return k.length > 0 && k.every((w) => kata.includes(w)); });
  return hit.length === 1 ? hit[0] : null;
}

/** Yang di-tag: shift kerja yang jamnya mencakup `jam` ("HH:MM"); tidak ada → semua yang masuk hari itu. */
export function pilihShift<T extends { code: string }>(rows: T[], jam: string): T[] {
  const kerja = rows.filter((r) => isShiftCode(r.code) && SHIFTS[r.code].working);
  const kini = kerja.filter((r) => { const d = SHIFTS[r.code as keyof typeof SHIFTS]; return d.start! <= jam && jam < d.end!; });
  return kini.length ? kini : kerja;
}

/** Nomor WA (62…) karyawan cabang yang sedang shift sekarang. */
async function nomorShift(branchId: string): Promise<string[]> {
  const now = new Date();
  const tgl = now.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  const jam = now.toLocaleTimeString("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });
  const users = await prisma.user.findMany({ where: { branchId, isActive: true }, select: { id: true, fullName: true, waNumber: true } });
  const { effectiveShiftCode } = await import("@/server/attendance/shift-schedule"); // jadwal tersimpan ?? pola bawaan
  const rows = await Promise.all(users.map(async (user) => ({ code: await effectiveShiftCode(user, new Date(`${tgl}T00:00:00Z`)), user })));
  return [...new Set(pilihShift(rows, jam).map((r) => toJid(r.user.waNumber).split("@")[0]))];
}

// office/gudang bukan toko, tidak ikut nota online.
const NONAKTIF = /office|kantor|gudang/i;
const NAMA: Record<string, string> = { SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia", WEBSITE: "Website", BLIBLI: "Blibli" };

// ---------- Pesanan dipisah per produk (stok di cabang lain) ----------
// Reply nama cabang ke FOTO produk di grup → produk itu saja disiapkan cabang itu; nota POS-nya terpisah.
// AkSetting "pisah:<platform>:<sn>" = { [kunciBarang(nama)]: { b: branchId, n?: ISO dicetak } }.
// ponytail: AkSetting (tanpa migration), semua baris "pisah:" dibaca di POS; pindah ke tabel kalau ribuan.
export type Pisah = Record<string, { b: string; n?: string }>;
export const kunciPisah = (platform: string, orderSn: string) => `pisah:${platform}:${orderSn}`;
export const kunciBarang = (nama: string) => nama.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Nama di caption foto vs nama barang di pesanan (web: caption bisa tanpa/dengan varian). */
export const samaBarang = (a: string, b: string) => { const x = kunciBarang(a), y = kunciBarang(b); return !!x && !!y && (x === y || x.startsWith(y) || y.startsWith(x)); };
/** Cabang barang ini di pesanan: entri pisah yang cocok, kalau tidak ada → null (ikut cabang pesanan). */
export function cabangBarang(pisah: Pisah, nama: string): { k: string; b: string; n?: string } | null {
  for (const [k, v] of Object.entries(pisah)) if (samaBarang(k, nama)) return { k, ...v };
  return null;
}
/** SKU barang pesanan online (nama → SKU): dari pesanan → gerak stok pesanan → Produk Accurate (nama persis, lalu per kata + ukuran). "" = tidak ketemu. */
export async function skuBarang(platform: string, orderSn: string, asal: { name?: string; sku?: string | null }[], names: string[]): Promise<(n: string) => string> {
  const gerak = await prisma.stokGerak.findMany({ where: { refType: "ORDER", refId: `${platform}:${orderSn}` }, select: { sku: true, nama: true } });
  // kandidat Accurate: awalan 3 kata nama web (nama web sering lebih panjang, mis. "... Silver Tennis Shoes - 39" vs "... Silver - 39")
  const awal = (n: string) => n.trim().split(/\s+/).slice(0, 3).join(" ");
  const acc = names.length ? await prisma.produkAccurate.findMany({ where: { aktif: true, upc: { not: null }, OR: names.map((n) => ({ name: { startsWith: awal(n), mode: "insensitive" as const } })) }, select: { upc: true, name: true } }) : [];
  const kata = (n: string) => n.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const ukuran = (n: string) => n.match(/-\s*([^-]+)$/)?.[1].trim().toLowerCase() ?? "";
  // ponytail: semua kata nama Accurate ada di nama web + ukuran sama; ambil yang katanya terbanyak
  const mirip = (n: string) => {
    const w = new Set(kata(n));
    return acc.filter((a) => ukuran(a.name) === ukuran(n) && kata(a.name).every((k) => w.has(k))).sort((x, y) => kata(y.name).length - kata(x.name).length)[0]?.upc;
  };
  return (n) =>
    asal.find((x) => x.sku && samaBarang(x.name ?? "", n))?.sku ??
    gerak.find((g) => samaBarang(g.nama ?? "", n))?.sku ??
    acc.find((a) => kunciBarang(a.name) === kunciBarang(n))?.upc ??
    mirip(n) ??
    "";
}
export async function bacaPisah(platform: string, orderSn: string): Promise<Pisah> {
  const r = await prisma.akSetting.findUnique({ where: { key: kunciPisah(platform, orderSn) } });
  return r ? (JSON.parse(r.value) as Pisah) : {};
}
export async function simpanPisah(platform: string, orderSn: string, v: Pisah) {
  const key = kunciPisah(platform, orderSn);
  if (!Object.keys(v).length) await prisma.akSetting.delete({ where: { key } }).catch(() => null);
  else await prisma.akSetting.upsert({ where: { key }, create: { key, value: JSON.stringify(v) }, update: { value: JSON.stringify(v) } });
}

const namaPendek = (n: string) => n.replace(/^Tirtonic\s+(Cabang\s+)?/i, "").toLowerCase();

/** Reply admin di grup → tetapkan cabang pesanan (notifikasi) atau cabang 1 produk (foto). true = ditangani. */
export async function balasanGrup(p: Any): Promise<boolean> {
  const r = parseReplyGrup(p);
  if (!r) return false;
  const log = await prisma.pushLog.findFirst({ where: { key: { startsWith: `grupmsg:${r.rep}:` } } });
  if (!log) return balasanFoto(r);
  const [platform, ...sn] = log.key.slice(`grupmsg:${r.rep}:`.length).split(":");
  const orderSn = sn.join(":");
  const branches = (await prisma.branch.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } })).filter((b) => !NONAKTIF.test(b.name));
  const cabang = cocokCabang(r.text, branches);
  if (!cabang) {
    // reply ke notifikasi pesanan tapi cabang tidak dikenal → beri tahu pilihan yang ada
    await gowaText(r.chat, `Cabang tidak dikenali. Untuk cetak nota, reply notifikasi pesanan dengan nama cabang: ${branches.map((b) => namaPendek(b.name)).join(" / ")}`, r.id).catch(() => null);
    return true;
  }
  const n = await prisma.marketplaceOrder.updateMany({ where: { platform, orderSn }, data: { branchId: cabang.id, notaAt: null } });
  if (n.count) {
    await import("@/server/stok-hub").then((m) => m.pindahCabangPesanan(platform, orderSn, cabang.id)).catch((e) => console.error("[stok hub] pindah cabang", e));
    const tag = await nomorShift(cabang.id).catch(() => []);
    await gowaText(r.chat, `✅ ${NAMA[platform] ?? platform} ${orderSn} disiapkan *${cabang.name}*.\nSilakan cetak nota di POS ${cabang.name} (tombol *Nota online*).${tag.length ? "\n" + tag.map((t) => "@" + t).join(" ") : ""}`, r.id, tag).catch(() => null);
  }
  return n.count > 0;
}

/** Reply nama cabang ke foto produk → produk itu disiapkan cabang itu (nota POS terpisah, stok pindah). */
async function balasanFoto(r: { chat: string; rep: string; text: string; id?: string }): Promise<boolean> {
  const log = await prisma.pushLog.findFirst({ where: { key: { startsWith: `grupfoto:${r.rep}:` } } });
  if (!log) return false;
  const [platform, orderSn, ...nm] = log.key.slice(`grupfoto:${r.rep}:`.length).split(":");
  const nama = nm.join(":");
  const branches = (await prisma.branch.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } })).filter((b) => !NONAKTIF.test(b.name));
  const cabang = cocokCabang(r.text, branches);
  if (!cabang) {
    await gowaText(r.chat, `Cabang tidak dikenali. Reply foto produk dengan nama cabang yang menyiapkan produk itu: ${branches.map((b) => namaPendek(b.name)).join(" / ")}`, r.id).catch(() => null);
    return true;
  }
  const o = await prisma.marketplaceOrder.findFirst({ where: { platform, orderSn }, select: { branchId: true, items: true } });
  if (!o) return false;
  const pisah = await bacaPisah(platform, orderSn);
  const ada = cabangBarang(pisah, nama);
  if (ada) delete pisah[ada.k];
  if (cabang.id !== o.branchId) pisah[kunciBarang(nama)] = { b: cabang.id }; // sama dengan cabang pesanan → tidak perlu dipisah
  await simpanPisah(platform, orderSn, pisah);
  const sku = ((o.items as { name?: string; sku?: string | null }[] | null) ?? []).find((i) => samaBarang(i.name ?? "", nama))?.sku;
  if (sku) await import("@/server/stok-hub").then((m) => m.pindahCabangBarang(platform, orderSn, sku, cabang.id)).catch((e) => console.error("[stok hub] pindah barang", e));
  const tag = await nomorShift(cabang.id).catch(() => []);
  await gowaText(r.chat, `✅ ${nama} (${NAMA[platform] ?? platform} ${orderSn}) disiapkan *${cabang.name}*.\nCetak nota produk ini di POS ${cabang.name} (tombol *Nota online*).${tag.length ? "\n" + tag.map((t) => "@" + t).join(" ") : ""}`, r.id, tag).catch(() => null);
  return true;
}

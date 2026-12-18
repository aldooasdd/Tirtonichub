// Inquiry (produk dikirim admin di Inbox) → closing otomatis: pelanggan belanja ≤ 7 hari setelah dikirim.
export const HARI_CLOSING = 7;
const MS = HARI_CLOSING * 86_400_000;

export type Kirim = { id: string; at: Date; kanal: string; phone: string | null; nama: string | null };
export type Beli = { key: string; at: Date; ref: string; omzet: number; sumber: "nota" | "marketplace" };
export type Putusan = { id: string; closing: boolean; sumber: string | null; ref: string | null; omzet: number | null; closingAt: Date | null };

/** key pembeli: WA → nomor 62xx; Shopee/Tokopedia → "<KANAL>:<nama kecil>". */
export const kunci = (k: Pick<Kirim, "kanal" | "phone" | "nama">) =>
  k.phone ?? ((k.kanal === "SHOPEE" || k.kanal === "TOKOPEDIA") && k.nama ? `${k.kanal}:${k.nama.trim().toLowerCase()}` : null);

/** Putuskan kiriman yang belum diputuskan. Belum ada belanja & belum lewat 7 hari → tetap menunggu (tidak dikembalikan). */
export function cocokkan(kirim: Kirim[], beli: Beli[], now: Date): Putusan[] {
  const out: Putusan[] = [];
  for (const k of kirim) {
    const key = kunci(k);
    const b = key ? beli.filter((x) => x.key === key && x.at >= k.at && +x.at - +k.at <= MS).sort((a, z) => +a.at - +z.at)[0] : undefined;
    if (b) out.push({ id: k.id, closing: true, sumber: b.sumber, ref: b.ref, omzet: b.omzet, closingAt: b.at });
    // IG/FB (tanpa nomor) tidak pernah otomatis "tidak" — tunggu tombol admin
    else if (key && +now - +k.at > MS) out.push({ id: k.id, closing: false, sumber: null, ref: null, omzet: null, closingAt: null });
  }
  return out;
}

export type Baris = { userId: string; kanal: string; sku: string; produk: string; closing: boolean | null; omzet: number | null };
export type Rekap = { key: string; label: string; kirim: number; closing: number; tidak: number; omzet: number };

/** Rekap per kunci. Persen closing = closing / (closing + tidak); yang menunggu tidak dihitung. */
export function rekap(rows: Baris[], by: (r: Baris) => [string, string]): Rekap[] {
  const m = new Map<string, Rekap>();
  for (const r of rows) {
    const [key, label] = by(r);
    const x = m.get(key) ?? { key, label, kirim: 0, closing: 0, tidak: 0, omzet: 0 };
    x.kirim++;
    if (r.closing === true) { x.closing++; x.omzet += r.omzet ?? 0; }
    if (r.closing === false) x.tidak++;
    m.set(key, x);
  }
  return [...m.values()].sort((a, b) => b.kirim - a.kirim);
}

export const persen = (r: Pick<Rekap, "closing" | "tidak">) => (r.closing + r.tidak ? Math.round((r.closing / (r.closing + r.tidak)) * 100) : null);

/** Periode Inquiry dari query: ?bulan=YYYY-MM (WIB) atau ?hari=7|30|90 terakhir (default 30). */
export function periodeInquiry(sp: { bulan?: string | null; hari?: string | null }) {
  const bulan = /^\d{4}-\d{2}$/.test(sp.bulan ?? "") ? sp.bulan! : null;
  const hari = [7, 30, 90].includes(Number(sp.hari)) ? Number(sp.hari) : 30;
  if (!bulan) return { bulan, hari, dari: new Date(Date.now() - hari * 86_400_000), sampai: new Date(Date.now() + 86_400_000), nama: `${hari}-hari` };
  const [y, m] = bulan.split("-").map(Number);
  return { bulan, hari, dari: new Date(`${bulan}-01T00:00:00+07:00`), sampai: new Date(`${m === 12 ? y + 1 : y}-${String((m % 12) + 1).padStart(2, "0")}-01T00:00:00+07:00`), nama: bulan };
}

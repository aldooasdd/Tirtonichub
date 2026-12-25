// Aturan hitung kasir /pos — dipakai layar kasir DAN server (server menghitung ulang, angka dari layar tidak dipercaya).

export const DISKON_BEBAS = 5; // % diskon tanpa persetujuan; di atasnya wajib "setuju" Owner lewat WA
export const DISKON_PILIHAN = [3, 5, 10, 15];
export const ALASAN_DISKON = ["Member / pelanggan tetap", "Bundling raket + senar", "Barang display / cacat ringan", "Pelatih / klub"];

export type BarisHitung = { sku: string; price: number; qty: number; name?: string };
export type Promo = { sku: string; nama: string; beli: number; pct: number };

/** Potongan promo otomatis: tiap kelipatan `beli` barang SKU itu, 1 barang diskon `pct`%. */
export function potonganPromo(lines: BarisHitung[], promos: Promo[]): { total: number; label: string[] } {
  let total = 0;
  const label: string[] = [];
  for (const p of promos) {
    if (p.beli < 1 || p.pct <= 0) continue;
    for (const l of lines.filter((x) => x.sku.toLowerCase() === p.sku.toLowerCase())) {
      const n = Math.floor(l.qty / p.beli);
      if (!n) continue;
      total += n * Math.round((l.price * Math.min(p.pct, 100)) / 100);
      label.push(p.nama);
    }
  }
  // Beli raket → jasa pasang senar gratis, 1 per raket (termasuk bawa senar sendiri).
  let raket = lines.reduce((n, l) => n + (l.name && kategori(l.name) === "Raket" ? l.qty : 0), 0);
  for (const l of lines.filter((x) => /^jasa-string/i.test(x.sku))) {
    const n = Math.min(l.qty, raket);
    if (n <= 0) break;
    raket -= n;
    total += nilaiBaris(l.price, n);
    label.push("Gratis pasang senar (beli raket)");
  }
  return { total, label };
}

/** rp = harga khusus: potongan nominal (Rp) yang disetujui Owner, menggantikan diskon %. */
export function hitung(lines: BarisHitung[], promos: Promo[], pct: number, rp = 0) {
  const sub = lines.reduce((n, l) => n + nilaiBaris(l.price, l.qty), 0);
  const promo = potonganPromo(lines, promos);
  const diskon = rp > 0 ? Math.min(rp, sub - promo.total) : Math.round(((sub - promo.total) * Math.max(0, Math.min(pct, 100))) / 100);
  return { sub, promo: promo.total, promoLabel: promo.label, diskon, total: sub - promo.total - diskon };
}

/** Kategori dari nama barang (katalog marketplace belum punya kategori). */
export const KATEGORI = ["Semua", "Raket", "Sepatu", "Senar", "Apparel", "Aksesoris", "Jasa"] as const;
// Jenis barang = kata kunci yang muncul PALING AWAL di nama: "Baju Tenis Mizuno … Racket Sport …" → Apparel,
// bukan Raket. Seri (posisi sama) → urutan aturan.
const ATURAN: [RegExp, (typeof KATEGORI)[number]][] = [
  [/jasa|pasang senar|stringing/, "Jasa"],
  [/kaus kaki|kaos kaki|sock|grip|peredam|dampener|\btas\b/, "Aksesoris"], // merek senar (MSV, Toalson, Luxilon, Toroline) juga bikin grip/peredam/tas
  [/baju|kaos|polo|shirt|short|skirt|skort|\brok\b|celana|jaket|jacket|hoodie|dress|topi|\bcap\b|visor|apparel|\btee\b|tank/, "Apparel"],
  // Merek/seri khusus senar: nama lokal Produk Master sering tanpa kata "senar" ("Signum Pro Thunderstorm").
  [/senar|string|reel|rpm |poly tour|hyper-g|alu power|gut|\b1[.,][0-3][0-9](?!\d)|isospeed|signum|toroline|grapplesnake|luxilon|\bmsv\b|toalson|kirschbaum|polyfibre|rexis|revolve|explosive/, "Senar"],
  [/sepatu|shoe|gel-|court ff|barricade|vapor|zoom/, "Sepatu"],
  [/raket|racket|racquet|pure |blade|speed |ezone|pro staff|radical|gravity|vcore|clash/, "Raket"],
];
export function kategori(name: string): (typeof KATEGORI)[number] {
  const n = name.toLowerCase();
  let best: { i: number; k: (typeof KATEGORI)[number] } | null = null;
  for (const [re, k] of ATURAN) {
    const i = n.search(re);
    if (i >= 0 && (!best || i < best.i)) best = { i, k };
  }
  return best?.k ?? "Aksesoris";
}

/** Senar boleh dijual 0,5 (hybrid); barang lain per 1. */
export const langkahQty = (name: string) => (kategori(name) === "Senar" ? 0.5 : 1);
export function qtySah(name: string, q: number): boolean {
  const s = langkahQty(name);
  return Number.isFinite(q) && q >= s && q <= 999 && Math.abs(q / s - Math.round(q / s)) < 1e-9;
}
/** Nilai baris dibulatkan ke rupiah (0,5 × harga ganjil). */
export const nilaiBaris = (price: number, qty: number) => Math.round(price * qty);
/** Tampilan qty: 0,5 / 1,5 / 2. */
export const fmtQty = (q: number) => q.toLocaleString("id-ID", { maximumFractionDigits: 1 });

/** Stok senar hybrid (stok tetap bilangan bulat): `terbuka` = ada ½ potongan sisa di SKU+cabang itu.
 *  Jual ½: belum ada sisa → potong 1 stok & sisa ½ terbuka; ada sisa → pakai sisa (stok tak dipotong).
 *  Retur ½ kebalikannya: ada sisa → jadi 1 utuh (stok +1); belum ada → jadi sisa ½. */
export function stokSetengah(q: number, terbuka: boolean, arah: "jual" | "retur"): { stok: number; terbuka: boolean } {
  const utuh = Math.floor(q + 1e-9);
  if (q - utuh < 0.25) return { stok: utuh, terbuka };
  if (arah === "jual") return terbuka ? { stok: utuh, terbuka: false } : { stok: utuh + 1, terbuka: true };
  return terbuka ? { stok: utuh + 1, terbuka: false } : { stok: utuh, terbuka: true };
}

/** Saran tambahan per kategori: kata kunci barang yang ditawarkan. */
export const SARAN: Partial<Record<ReturnType<typeof kategori>, { cari: RegExp; teks: string }>> = {
  Senar: { cari: /jasa|pasang senar|stringing/i, teks: "Sekalian pasang senar ini?" },
  Raket: { cari: /overgrip/i, teks: "Raket baru biasanya perlu overgrip" },
  Sepatu: { cari: /kaus kaki|sock/i, teks: "Tawarkan kaus kaki tenis" },
};

/** Balasan WA persetujuan → keputusan. */
export function keputusanWa(text: string): "SETUJU" | "TOLAK" | null {
  const t = text.trim().toLowerCase();
  if (/^(setuju|acc)\b/.test(t)) return "SETUJU"; // ponytail: "ok"/"ya" sengaja tidak dihitung — terlalu umum di chat lain
  if (/^tolak\b/.test(t)) return "TOLAK";
  return null;
}

export const normPhone = (v: string) => {
  const d = v.replace(/\D/g, "");
  const n = d.startsWith("62") ? d : d.startsWith("0") ? "62" + d.slice(1) : d.startsWith("8") ? "62" + d : d;
  return n.length >= 9 && n.length <= 15 ? n : null;
};

/** Siapa boleh memutuskan dari web: DISKON → Boss/Admin; RETUR → Stock Room/Boss/Admin. */
export const bolehPutus = (kind: string, roles: string[]) => roles.some((r) => r === "BOSS" || r === "ADMIN" || (kind === "RETUR" && r === "STOCK_ROOM"));

export type BarisBayar = { method: string; amount: number; qrisId?: string | null };
/** Split: baris pembayaran kasir → payments BERSIH (tunai digabung, dikurangi kembalian) + kembalian.
 *  Hanya tunai yang boleh melebihi sisa; non-tunai total ≤ tagihan. metode = daftar resmi (non-tunai + "QRIS"). */
export function bagiSplit(rows: BarisBayar[], total: number, metode: string[]): { payments: { method: string; amount: number; ref?: string }[]; change: number } | { error: string } {
  if (!rows.length) return { error: "Tambah baris pembayaran." };
  let tunai = 0;
  let non = 0;
  const payments: { method: string; amount: number; ref?: string }[] = [];
  for (const r of rows) {
    const amt = Math.round(Number(r.amount)) || 0;
    if (amt <= 0) return { error: "Nominal tiap pembayaran harus lebih dari 0." };
    if (r.method === "Tunai") tunai += amt;
    else if (metode.includes(r.method)) {
      non += amt;
      payments.push({ method: r.method, amount: amt, ...(r.method === "QRIS" ? { ref: r.qrisId ?? "" } : {}) });
    } else return { error: `Metode ${r.method || "-"} tidak valid.` };
  }
  if (non > total) return { error: "Pembayaran non-tunai melebihi total." };
  if (non + tunai < total) return { error: `Pembayaran kurang Rp${(total - non - tunai).toLocaleString("id-ID")}.` };
  const bersih = total - non;
  return { payments: bersih ? [{ method: "Tunai", amount: bersih }, ...payments] : payments, change: tunai - bersih };
}

// ---------- Struk (cetak 80 mm & PDF WA) ----------
export const WEB_STRUK = "https://www.tirtonic.com";
// Ace Points dipakai di kasir: semua saldo sekaligus, maksimal sebesar total (sisa tetap tersimpan). Min. tukar sama dengan tirtonic.com.
export const ACE_RP = 1000;
export const MIN_POIN = 50;
export const poinMaks = (saldo: number, total: number) => (saldo >= MIN_POIN ? Math.max(0, Math.min(Math.floor(saldo), Math.floor(total / ACE_RP))) : 0);
export const CS_STRUK = "0851-1145-5113"; // Customer Care, sama semua cabang
export const WA_ADMIN = [CS_STRUK, "0851-6321-5511"] as const; // WA admin 1 & 2 di kaki struk
export const IG_STRUK = "@tirtonic.id";
export const SLOGAN_STRUK = "Authentic | Trusted | Specialized";
/** Alamat cabang dipendekkan untuk struk (tanpa RW, Kec./Kota/Kabupaten, provinsi & kode pos). */
export const alamatPendek = (a: string) =>
  a.replace(/,\s*(Daerah Istimewa Yogyakarta|DI Yogyakarta|Jawa Tengah|Jawa Timur|Jawa Barat)\b.*$/i, "").replace(/RW\.?\s*\d+,\s*/gi, "").replace(/\b(Kec\.|Kota|Kabupaten)\s+/g, "");
/** Link riwayat belanja & poin pelanggan (QR di struk). Nomor kosong → beranda. */
export const linkRiwayat = (phone?: string | null) => {
  const no = (phone ?? "").replace(/\D/g, "");
  return no.length >= 10 ? `${WEB_STRUK}/riwayat/${no.replace(/^0/, "62")}` : WEB_STRUK;
};

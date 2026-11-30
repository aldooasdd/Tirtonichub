// Aturan hitung kasir /pos — dipakai layar kasir DAN server (server menghitung ulang, angka dari layar tidak dipercaya).

export const DISKON_BEBAS = 5; // % diskon tanpa persetujuan; di atasnya wajib "setuju" Owner lewat WA
export const DISKON_PILIHAN = [3, 5, 10, 15];
export const ALASAN_DISKON = ["Member / pelanggan tetap", "Bundling raket + senar", "Barang display / cacat ringan", "Pelatih / klub"];

export type BarisHitung = { sku: string; price: number; qty: number };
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
  return { total, label };
}

export function hitung(lines: BarisHitung[], promos: Promo[], pct: number) {
  const sub = lines.reduce((n, l) => n + l.price * l.qty, 0);
  const promo = potonganPromo(lines, promos);
  const diskon = Math.round(((sub - promo.total) * Math.max(0, Math.min(pct, 100))) / 100);
  return { sub, promo: promo.total, promoLabel: promo.label, diskon, total: sub - promo.total - diskon };
}

/** Kategori dari nama barang (katalog marketplace belum punya kategori). */
export const KATEGORI = ["Semua", "Raket", "Sepatu", "Senar", "Apparel", "Aksesoris", "Jasa"] as const;
export function kategori(name: string): (typeof KATEGORI)[number] {
  const n = name.toLowerCase();
  if (/jasa|pasang senar|stringing/.test(n)) return "Jasa";
  if (/senar|string|reel|rpm |poly tour|hyper-g|alu power|gut|\b1[.,][1-3][0-9]\b/.test(n)) return "Senar";
  if (/sepatu|shoe|gel-|court ff|barricade|vapor|zoom/.test(n)) return "Sepatu";
  if (/raket|racket|racquet|pure |blade|speed |ezone|pro staff|radical|gravity|vcore|clash/.test(n)) return "Raket";
  if (/kaos|kaus kaki|sock|polo|shirt|short|skirt|celana|jaket|jacket|dress|topi|cap|visor|apparel|tee/.test(n)) return n.includes("sock") || n.includes("kaus kaki") ? "Aksesoris" : "Apparel";
  return "Aksesoris";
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

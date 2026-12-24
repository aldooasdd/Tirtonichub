import Link from "next/link";
import { requireOnlineSales } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { fmtWIB } from "@/lib/datetime";
import { SubmitButton } from "@/components/ui/submit-button";

type Item = { name: string; qty: number; sku?: string | null };
type Ch = "online" | "offline";
type SP = { bayar?: string; semua?: string; tanggal?: string; cabang?: string };

const rupiah = (n: number) => "Rp " + new Intl.NumberFormat("id-ID").format(n);
const ymd = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "");
const ALL_CAP = 500;

const kata = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w.length >= 2);
let indeks: { at: number; fotoSku: Map<string, string>; fotoNama: (nama: string) => string | undefined } | null = null;
/** Indeks foto Produk Master (SKU + kata nama/varian), disimpan 10 menit supaya "Show more" (500 baris) tidak lambat. */
async function indeksFoto() {
  if (indeks && Date.now() - indeks.at < 10 * 60_000) return indeks;
  const katalog = await prisma.marketplaceItem.findMany({ where: { image: { not: null }, deletedAt: null }, select: { sku: true, localSku: true, name: true, localName: true, variant: true, image: true } });
  const fotoSku = new Map<string, string>();
  for (const m of katalog) for (const k of [m.localSku, m.sku]) if (k && !fotoSku.has(k.toUpperCase())) fotoSku.set(k.toUpperCase(), m.image!);
  const kecil = (u: string) => (/susercontent\.com\/file\/[^_/]+$/.test(u) ? `${u}_tn` : u); // Shopee: versi thumbnail
  const kat = katalog.map((m) => ({ img: kecil(m.image!), w: new Set(kata(`${m.localName ?? m.name} ${m.variant ?? ""}`)) }));
  const pos = new Map<string, number[]>(); // kata → indeks katalog
  kat.forEach((k, i) => k.w.forEach((w) => (pos.get(w) ?? pos.set(w, []).get(w)!).push(i)));
  const cache = new Map<string, string | undefined>();
  // cocok nama = ≥70% kata nota ada di nama+varian Produk Master; kandidat hanya dari 2 kata paling jarang
  const fotoNama = (nama: string) => {
    if (cache.has(nama)) return cache.get(nama);
    const w = kata(nama);
    const jarang = w.filter((x) => pos.has(x)).sort((x, y) => pos.get(x)!.length - pos.get(y)!.length).slice(0, 2);
    let best: { img: string; skor: number } | undefined;
    for (const i of new Set(jarang.flatMap((x) => pos.get(x)!))) {
      const skor = w.filter((x) => kat[i].w.has(x)).length / w.length;
      if (skor >= 0.7 && (!best || skor > best.skor)) best = { img: kat[i].img, skor };
    }
    cache.set(nama, best?.img);
    return best?.img;
  };
  indeks = { at: Date.now(), fotoSku, fotoNama };
  return indeks;
} // ponytail: "tampilkan semua" dibatasi 500 baris; tambah paginasi kalau sering lewat

/** Riwayat penjualan yang sudah disetujui: online & offline di kartu terpisah, 5 terbaru + tampilkan semua. */
/** Filter metode bayar (offline): teks metode di nota tidak seragam → pola ILIKE per kelompok. */
const METODE: Record<string, string[]> = {
  Tunai: ["%tunai%", "%cash%"],
  QRIS: ["%qris%"],
  "QRIS BCA": ["%qris%bca%"],
  "QRIS Mandiri": ["%qris%mandiri%"],
  "QRIS BRI": ["%qris%bri%"],
  Debit: ["%debit%"],
  Transfer: ["%transfer%"],
  "Kartu kredit": ["cc %", "%kredit%"],
  Website: ["%web%"],
};

export default async function RiwayatPenjualanPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireOnlineSales();
  const sp = await searchParams;
  const tanggal = ymd(sp.tanggal);
  const cabang = sp.cabang ?? "";
  const bayar = sp.bayar && METODE[sp.bayar] ? sp.bayar : "";
  const semua: Ch | null = sp.semua === "online" || sp.semua === "offline" ? sp.semua : null;

  // Filter tanggal = hari disetujui (WIB).
  const day = tanggal ? new Date(`${tanggal}T00:00:00+07:00`) : null;
  const approvedAt = { not: null, ...(day ? { gte: day, lt: new Date(day.getTime() + 86400_000) } : {}) };

  const branches = await prisma.branch.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
  // ponytail: ambil id nota offline yang cocok lalu IN — cukup untuk ribuan nota; pindah ke kolom metode kalau lambat
  const idBayar = bayar
    ? (
        await prisma.$queryRaw<{ id: string }[]>`select r.id from "SalesReport" r where r.channel = 'offline' and r."approvedAt" is not null and jsonb_typeof(r.payments::jsonb) = 'array' and exists (select 1 from jsonb_array_elements(r.payments::jsonb) p where trim(p->>'method') ilike any(${METODE[bayar]}))`
      ).map((r) => r.id)
    : null;

  const load = (ch: Ch) =>
    prisma.salesReport.findMany({
      where: { channel: ch, approvedAt, ...(ch === "offline" && cabang ? { branchId: cabang } : {}), ...(ch === "offline" && idBayar ? { id: { in: idBayar } } : {}) },
      orderBy: { approvedAt: "desc" },
      take: semua === ch ? ALL_CAP : semua ? 0 : 5,
      select: { id: true, soldAt: true, customer: true, branchName: true, grandTotal: true, items: true, approvedAt: true, approvedById: true, notaNo: true, salesman: true, salesUserId: true, employee: true, payments: true, productPhotoKeys: true },
    });
  const [online, offline] = await Promise.all([load("online"), load("offline")]);

  const semuaBaris = [...online, ...offline];
  const ids = [...new Set(semuaBaris.flatMap((r) => [r.approvedById, r.salesUserId]).filter((x): x is string => !!x))];
  // Foto produk: foto yang diunggah sales, kalau tidak ada → foto Produk Master (SKU POS, atau nama barang dari nota).
  const skuBarang = (it: Item) => it.sku ?? it.name.match(/\(([^()]+)\)$/)?.[1] ?? null;
  const { fotoSku, fotoNama } = await indeksFoto();
  const fotoBarang = (it: Item) => fotoSku.get((skuBarang(it) ?? "").toUpperCase()) ?? (/^jasa\b/i.test(it.name) ? undefined : fotoNama(it.name.replace(/\s*\([^()]+\)$/, "")));
  // Online: marketplace dari no. pesanan (MarketplaceOrder) atau teks pembayaran.
  const sns = online.map((r) => r.notaNo).filter((x): x is string => !!x);
  const mpOrder = new Map((sns.length ? await prisma.marketplaceOrder.findMany({ where: { orderSn: { in: sns } }, select: { orderSn: true, platform: true } }) : []).map((o) => [o.orderSn, o.platform]));
  const LABEL_MP: Record<string, string> = { SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia", WEBSITE: "Website", BLIBLI: "Blibli" };
  const marketplace = (r: (typeof online)[number]) => {
    const p = r.notaNo ? mpOrder.get(r.notaNo) : undefined;
    if (p) return LABEL_MP[p] ?? p;
    const t = `${JSON.stringify(r.payments)} ${r.notaNo ?? ""}`;
    return /shopee/i.test(t) ? "Shopee" : /tokopedia|tokped|tiktok/i.test(t) ? "Tokopedia" : /tirtonic\.com|website|\bweb\b/i.test(t) ? "Website" : /lazada/i.test(t) ? "Lazada" : /blibli/i.test(t) ? "Blibli" : "Online";
  };
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } });
  const nameOf = new Map(users.map((u) => [u.id, u.fullName]));
  const sales = (r: (typeof online)[number]) => r.salesman || (r.salesUserId && nameOf.get(r.salesUserId)) || r.employee || "-";

  const qs = (extra: Record<string, string>) => {
    const p = new URLSearchParams({ ...(tanggal && { tanggal }), ...(cabang && { cabang }), ...(bayar && { bayar }), ...extra });
    const s = p.toString();
    return s ? `?${s}` : "?";
  };

  const card = (ch: Ch, rows: typeof online) => (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <h2 className="font-semibold">{ch === "online" ? "Penjualan Online" : "Penjualan Offline (Cabang)"}</h2>
      {rows.length === 0 ? (
        <p className="text-14 text-muted-foreground">Belum ada riwayat.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-14">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="p-2">Disetujui</th>
                <th className="p-2">Tgl jual</th>
                {ch === "offline" && <th className="p-2">Cabang</th>}
                <th className="p-2">Pelanggan</th>
                <th className="p-2">Barang</th>
                <th className="p-2">{ch === "online" ? "Marketplace" : "Sales"}</th>
                <th className="p-2 text-right">Total</th>
                <th className="p-2">Disetujui oleh</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const items = (Array.isArray(r.items) ? r.items : []) as Item[];
                const foto = r.productPhotoKeys[0] ? `/api/file?key=${encodeURIComponent(r.productPhotoKeys[0])}` : items.map(fotoBarang).find(Boolean);
                return (
                  <tr key={r.id} className="border-b align-top last:border-b-0">
                    <td className="p-2 whitespace-nowrap">{r.approvedAt ? fmtWIB(r.approvedAt) : "-"}</td>
                    <td className="p-2 whitespace-nowrap">{fmtWIB(r.soldAt)}</td>
                    {ch === "offline" && <td className="p-2">{r.branchName || "-"}</td>}
                    <td className="p-2">{r.customer || "-"}</td>
                    <td className="p-2">
                      <div className="flex items-start gap-2">
                        {foto ? (
                          <a href={foto} target="_blank" rel="noopener" className="shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element -- foto produk storage / CDN marketplace */}
                            <img src={foto} alt="" loading="lazy" className="size-12 rounded-md border object-cover" />
                          </a>
                        ) : (
                          <span className="size-12 shrink-0 rounded-md border bg-muted" />
                        )}
                        <span>{items.map((it) => `${it.qty || 1}× ${it.name.replace(/\s*\([^()]+\)$/, "")}`).join(", ") || "-"}</span>
                      </div>
                    </td>
                    <td className="p-2 whitespace-nowrap">{ch === "online" ? marketplace(r) : sales(r)}</td>
                    <td className="p-2 text-right tabular-nums">{rupiah(r.grandTotal)}</td>
                    <td className="p-2">{(r.approvedById && nameOf.get(r.approvedById)) || "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {semua === ch && rows.length === ALL_CAP && (
            <p className="pt-2 text-12 text-muted-foreground">Menampilkan {ALL_CAP} terbaru. Pilih tanggal untuk melihat yang lebih lama.</p>
          )}
        </div>
      )}
      {(semua === ch || rows.length === 5) && (
        <Link
          href={semua === ch ? qs({}) : qs({ semua: ch })}
          className="block w-full rounded-md border py-2 text-center text-14 font-medium hover:bg-muted"
        >
          {semua === ch ? "Show less" : "Show more"}
        </Link>
      )}
    </section>
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-24 font-semibold">Riwayat Penjualan</h1>
        <p className="text-14 text-muted-foreground">Penjualan online & offline yang sudah disetujui.</p>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-2">
        {semua && <input type="hidden" name="semua" value={semua} />}
        <label className="flex flex-col gap-1 text-12 text-muted-foreground">
          Tanggal disetujui
          <input type="date" name="tanggal" defaultValue={tanggal} className="h-9 rounded-md border bg-card px-2 text-14" />
        </label>
        <label className="flex flex-col gap-1 text-12 text-muted-foreground">
          Cabang (offline)
          <select name="cabang" defaultValue={cabang} className="h-9 rounded-md border bg-card px-2 text-14">
            <option value="">Semua cabang</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-12 text-muted-foreground">
          Metode bayar (offline)
          <select name="bayar" defaultValue={bayar} className="h-9 rounded-md border bg-card px-2 text-14">
            <option value="">Semua metode</option>
            {Object.keys(METODE).map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <SubmitButton polos type="submit" className="h-9 rounded-md border bg-card px-3 text-14 font-medium">
          Terapkan
        </SubmitButton>
        {(tanggal || cabang || bayar) && (
          <Link href={semua ? `?semua=${semua}` : "?"} className="h-9 px-2 text-14 leading-9 text-muted-foreground">
            Reset
          </Link>
        )}
      </form>

      {semua !== "offline" && card("online", online)}
      {semua !== "online" && card("offline", offline)}
    </div>
  );
}

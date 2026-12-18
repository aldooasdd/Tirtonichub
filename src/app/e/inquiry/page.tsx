import { prisma } from "@/server/db";
import { requireMedia } from "@/server/auth/rbac";
import { mediaAccess } from "@/server/media/auth";
import { perbaruiClosing, tandaiInquiry } from "@/server/actions/inquiry";
import { rekap, persen, HARI_CLOSING, type Rekap } from "@/lib/inquiry";
import { produkInbox, type BarisProduk } from "@/server/inquiry-produk";

export const dynamic = "force-dynamic";

const KANAL: Record<string, string> = { WA: "WhatsApp", IG: "Instagram DM", IGK: "Komentar IG", FB: "Facebook", SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia" };
const SUMBER: Record<string, string> = { nota: "Nota toko", marketplace: "Order marketplace", manual: "Ditandai admin" };
const PERIODE = [7, 30, 90];
const rp = (n: number) => "Rp" + new Intl.NumberFormat("id-ID").format(n);
const tgl = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const lalu = (hari: number) => new Date(Date.now() - hari * 86_400_000);

function Tabel({ judul, rows, max = 20 }: { judul: string; rows: Rekap[]; max?: number }) {
  return (
    <section className="rounded-xl border bg-white p-4">
      <h2 className="mb-2 text-14 font-semibold">{judul}</h2>
      {rows.length === 0 ? <p className="text-12 text-[#73777F]">Belum ada data.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-12">
            <thead className="text-left text-[#73777F]">
              <tr><th className="py-1 pr-2 font-medium"></th><th className="px-2 text-right font-medium">Dikirim</th><th className="px-2 text-right font-medium">Closing</th><th className="px-2 text-right font-medium">Tidak</th><th className="px-2 text-right font-medium">%</th><th className="pl-2 text-right font-medium">Omzet</th></tr>
            </thead>
            <tbody>
              {rows.slice(0, max).map((r) => (
                <tr key={r.key} className="border-t">
                  <td className="max-w-[260px] truncate py-1.5 pr-2" title={r.label}>{r.label}</td>
                  <td className="px-2 text-right tabular-nums">{r.kirim}</td>
                  <td className="px-2 text-right tabular-nums">{r.closing}</td>
                  <td className="px-2 text-right tabular-nums">{r.tidak}</td>
                  <td className="px-2 text-right font-semibold tabular-nums">{persen(r) ?? "–"}{persen(r) != null && "%"}</td>
                  <td className="pl-2 text-right tabular-nums">{rp(r.omzet)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function TabelProduk({ judul, ket, rows, max = 30 }: { judul: string; ket: string; rows: BarisProduk[]; max?: number }) {
  return (
    <section className="rounded-xl border bg-white p-4">
      <h2 className="text-14 font-semibold">{judul}</h2>
      <p className="mb-2 text-12 text-[#73777F]">{ket}</p>
      {rows.length === 0 ? <p className="text-12 text-[#73777F]">Belum ada data.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-12">
            <thead className="text-left text-[#73777F]">
              <tr><th className="py-1 pr-2 font-medium"></th><th className="px-2 text-right font-medium">Chat</th><th className="px-2 text-right font-medium">Closing</th><th className="px-2 text-right font-medium">%</th><th className="pl-2 text-right font-medium">Omzet</th></tr>
            </thead>
            <tbody>
              {rows.slice(0, max).map((r) => (
                <tr key={r.key} className="border-t">
                  <td className="max-w-[280px] truncate py-1.5 pr-2" title={r.label}>{r.label}</td>
                  <td className="px-2 text-right tabular-nums">{r.chat}</td>
                  <td className="px-2 text-right tabular-nums">{r.closing}</td>
                  <td className="px-2 text-right font-semibold tabular-nums">{Math.round((r.closing / r.chat) * 100)}%</td>
                  <td className="pl-2 text-right tabular-nums">{rp(r.omzet)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Inquiry (Studio → Performance): produk yang dikirim admin di Inbox + persen closing. Hanya admin penuh (sama dengan CPR). */
export default async function InquiryPage({ searchParams }: { searchParams: Promise<{ hari?: string; bulan?: string }> }) {
  const acc = await mediaAccess(await requireMedia());
  if (!acc.full) return <div className="p-6 text-sm text-[#73777F]">Inquiry hanya untuk admin penuh.</div>;
  const sp = await searchParams;
  // Per bulan (WIB) atau N hari terakhir.
  const bulan = /^\d{4}-\d{2}$/.test(sp.bulan ?? "") ? sp.bulan! : null;
  const hari = PERIODE.includes(Number(sp.hari)) ? Number(sp.hari) : 30;
  const dari = bulan ? new Date(`${bulan}-01T00:00:00+07:00`) : lalu(hari);
  const [y, m] = (bulan ?? "0-0").split("-").map(Number);
  const sampai = bulan ? new Date(`${m === 12 ? y + 1 : y}-${String((m % 12) + 1).padStart(2, "0")}-01T00:00:00+07:00`) : undefined;
  await perbaruiClosing();
  const data = await prisma.inboxKirim.findMany({ where: { at: { gte: dari, ...(sampai ? { lt: sampai } : {}) } }, orderBy: { at: "desc" } });
  const produk = await produkInbox(dari, sampai ?? lalu(-1));
  const produkClosing = produk.filter((r) => r.closing > 0).sort((a, b) => b.closing - a.closing || b.omzet - a.omzet);
  const users = new Map((await prisma.user.findMany({ where: { id: { in: [...new Set(data.map((d) => d.userId))] } }, select: { id: true, fullName: true } })).map((u) => [u.id, u.fullName]));
  const [total] = rekap(data, () => ["all", "Semua"]);
  const menunggu = data.filter((d) => d.closing === null).length;
  const produkLaris = rekap(data, (r) => [r.sku, r.produk]);
  // banyak ditanya tapi jarang closing: ≥3 kali diputuskan, % terendah
  const produkSepi = produkLaris.filter((r) => r.closing + r.tidak >= 3).sort((a, b) => (persen(a) ?? 0) - (persen(b) ?? 0) || b.kirim - a.kirim);

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 text-[#1B1C1F]">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Inquiry</h1>
          <p className="text-12 text-[#73777F]">Produk yang dikirim admin di Inbox. Closing otomatis bila pelanggan belanja ≤ {HARI_CLOSING} hari (nota toko lewat nomor WA, Shopee/Tokopedia lewat username). IG/FB ditandai manual.</p>
        </div>
        <nav className="flex flex-wrap items-center gap-1">
          {PERIODE.map((h) => <a key={h} href={`?hari=${h}`} className={`rounded-md border px-2.5 py-1 text-12 ${!bulan && h === hari ? "bg-[#1B1C1F] text-white" : "bg-white"}`}>{h} hari</a>)}
          <form className="flex items-center gap-1">
            <input type="month" name="bulan" defaultValue={bulan ?? ""} className={`h-7 rounded-md border px-2 text-12 ${bulan ? "border-[#1B1C1F]" : ""}`} />
            <button className="h-7 rounded-md border bg-white px-2.5 text-12">Per bulan</button>
          </form>
        </nav>
      </header>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[["Dikirim", String(total?.kirim ?? 0)], ["Closing", String(total?.closing ?? 0)], ["Persen closing", total && persen(total) != null ? `${persen(total)}%` : "–"], ["Menunggu", String(menunggu)], ["Omzet", rp(total?.omzet ?? 0)]].map(([k, v]) => (
          <div key={k} className="rounded-xl border bg-white p-3"><p className="text-12 text-[#73777F]">{k}</p><p className="text-lg font-semibold tabular-nums">{v}</p></div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Tabel judul="Closing per admin" rows={rekap(data, (r) => [r.userId, users.get(r.userId) ?? "?"])} />
        <Tabel judul="Per kanal" rows={rekap(data, (r) => [r.kanal, KANAL[r.kanal] ?? r.kanal])} />
        <TabelProduk judul="Produk paling dibahas" ket="Jumlah percakapan yang menyebut produk ini (isi chat WA/IG + Kirim produk). Semua ukuran digabung." rows={produk} />
        <TabelProduk judul="Produk paling closing" ket={`Pelanggan yang membahas lalu membeli produk yang sama ≤ ${HARI_CLOSING} hari (nota toko, tirtonic.com, Shopee/Tokopedia; dicocokkan nomor WA, username, atau nama).`} rows={produkClosing} />
        <Tabel judul="Kirim produk per item" rows={produkLaris} />
        <Tabel judul="Banyak ditanya, jarang closing" rows={produkSepi} max={10} />
      </div>

      <section className="rounded-xl border bg-white p-4">
        <h2 className="mb-2 text-14 font-semibold">Riwayat kiriman</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-12">
            <thead className="text-left text-[#73777F]">
              <tr><th className="py-1 pr-2 font-medium">Waktu</th><th className="px-2 font-medium">Admin</th><th className="px-2 font-medium">Kanal</th><th className="px-2 font-medium">Pelanggan</th><th className="px-2 font-medium">Produk</th><th className="px-2 text-right font-medium">Harga</th><th className="pl-2 font-medium">Status</th></tr>
            </thead>
            <tbody>
              {data.slice(0, 200).map((d) => (
                <tr key={d.id} className="border-t align-top">
                  <td className="py-1.5 pr-2 whitespace-nowrap">{tgl(d.at)}</td>
                  <td className="px-2">{users.get(d.userId) ?? "?"}</td>
                  <td className="px-2">{KANAL[d.kanal] ?? d.kanal}</td>
                  <td className="max-w-[160px] truncate px-2">{d.nama || d.phone || "–"}</td>
                  <td className="max-w-[240px] truncate px-2" title={d.produk}>{d.produk}</td>
                  <td className="px-2 text-right tabular-nums">{rp(d.harga)}</td>
                  <td className="pl-2">
                    {d.closing === null ? (
                      <form action={tandaiInquiry} className="flex flex-wrap items-center gap-1">
                        <input type="hidden" name="id" value={d.id} />
                        <span className="text-[#73777F]">Menunggu</span>
                        <input name="omzet" inputMode="numeric" placeholder="Omzet (opsional)" className="h-7 w-28 rounded-md border px-2" />
                        <button name="v" value="closing" className="h-7 rounded-md bg-[#1B1C1F] px-2 text-white">Closing</button>
                        <button name="v" value="tidak" className="h-7 rounded-md border px-2">Tidak</button>
                      </form>
                    ) : (
                      <form action={tandaiInquiry} className="flex flex-wrap items-center gap-1">
                        <input type="hidden" name="id" value={d.id} />
                        <span className={d.closing ? "font-semibold text-green-700" : "text-[#73777F]"}>{d.closing ? `Closing${d.omzet ? ` · ${rp(d.omzet)}` : ""}` : "Tidak closing"}</span>
                        {d.sumber && <span className="text-[#73777F]">({SUMBER[d.sumber] ?? d.sumber})</span>}
                        {!d.closing && <input name="omzet" inputMode="numeric" placeholder="Omzet (opsional)" className="h-7 w-28 rounded-md border px-2" />}
                        <button name="v" value={d.closing ? "tidak" : "closing"} className="h-7 rounded-md border px-2 text-[#73777F]">{d.closing ? "Jadikan tidak" : "Jadikan closing"}</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data.length > 200 && <p className="mt-2 text-12 text-[#73777F]">Menampilkan 200 terbaru dari {data.length}.</p>}
      </section>
    </div>
  );
}

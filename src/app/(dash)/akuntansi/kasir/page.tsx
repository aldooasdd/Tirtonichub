import { requireAk, can } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { cutoff, hariIni, isTgl, awalHari, akhirHari, saldoPer, petaSemua, tglWib } from "@/server/akuntansi";
import { kota } from "@/lib/akuntansi/aturan";
import { PostingForm } from "@/components/akuntansi/posting-form";
import { Judul, Pesan, Kotak, Tabel, Belum, rp, inputCls, tombolCls } from "@/components/akuntansi/ui";

export default async function KasirPage({ searchParams }: { searchParams: Promise<{ tgl?: string; cabang?: string; ok?: string; err?: string }> }) {
  const ctx = await requireAk("kasir");
  const sp = await searchParams;
  if (!(await cutoff())) return (<div className="space-y-5"><Judul judul="Penjualan & Kas" /><Belum /></div>);
  const semuaCabang = ctx.allRoles.some(can.akFinance);
  const [cabangList, saya] = await Promise.all([
    prisma.branch.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ctx.branchId ? prisma.branch.findUnique({ where: { id: ctx.branchId }, select: { id: true, name: true } }) : null,
  ]);
  const pilihan = semuaCabang ? cabangList : saya ? [saya] : [];
  const cab = pilihan.find((b) => b.id === sp.cabang) ?? saya ?? pilihan[0];
  if (!cab) return (<div className="space-y-5"><Judul judul="Penjualan & Kas" /><Kotak><p className="text-14">Akun ini belum terhubung ke cabang.</p></Kotak></div>);
  const tgl = isTgl(sp.tgl) ? sp.tgl : hariIni();
  const rentang = { gte: awalHari(tgl), lte: akhirHari(tgl) };
  const [nota, keluar, setor, akun, peta] = await Promise.all([
    prisma.salesReport.findMany({ where: { branchId: cab.id, channel: "offline", soldAt: rentang }, orderBy: { soldAt: "asc" }, select: { id: true, notaNo: true, soldAt: true, grandTotal: true, payments: true, branchApprovedAt: true, approvedAt: true } }),
    prisma.cashout.findMany({ where: { branchId: cab.id, spentAt: rentang }, select: { id: true, description: true, category: true, amount: true, source: true, approvedAt: true } }),
    prisma.cashDeposit.findMany({ where: { branchId: cab.id, depositedAt: rentang }, select: { id: true, amount: true, depositedAt: true } }),
    saldoPer(tgl),
    petaSemua(),
  ]);
  const ids = [...nota.map((x) => x.id), ...keluar.map((x) => x.id), ...setor.map((x) => x.id)];
  const jurnal = new Map((await prisma.akJurnal.findMany({ where: { refId: { in: ids } }, select: { refId: true, no: true } })).map((j) => [j.refId, j.no]));
  const k = kota(cab.name);
  const kasKode = peta.get(`bayar:Tunai:${k}`);
  const kas = akun.find((a) => a.kode === kasKode);
  const perMetode = new Map<string, number>();
  for (const x of nota) for (const p of (x.payments as { method: string; amount: number }[]) ?? []) perMetode.set(p.method, (perMetode.get(p.method) ?? 0) + (Number(p.amount) || 0));
  const status = (r: { branchApprovedAt: Date | null; approvedAt: Date | null }) => (r.approvedAt ? "ACC Finance" : r.branchApprovedAt ? "ACC cabang" : "Menunggu ACC");
  return (
    <div className="space-y-5">
      <Judul judul="Penjualan & Kas" ket={`${cab.name} · ${tgl}`}>
        <form method="get" className="flex flex-wrap items-end gap-2">
          {pilihan.length > 1 && (
            <select name="cabang" defaultValue={cab.id} className={inputCls}>
              {pilihan.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          <input type="date" name="tgl" defaultValue={tgl} className={inputCls} />
          <button className={tombolCls}>Terapkan</button>
        </form>
      </Judul>
      <Pesan sp={sp} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kotak><p className="text-13 text-muted-foreground">Penjualan</p><p className="mt-1 text-20 font-semibold tabular-nums">Rp{rp(nota.reduce((s, x) => s + x.grandTotal, 0))}</p><p className="text-13 text-muted-foreground">{nota.length} nota</p></Kotak>
        <Kotak><p className="text-13 text-muted-foreground">Tunai masuk</p><p className="mt-1 text-20 font-semibold tabular-nums">Rp{rp(perMetode.get("Tunai") ?? 0)}</p></Kotak>
        <Kotak><p className="text-13 text-muted-foreground">Setor ke bank</p><p className="mt-1 text-20 font-semibold tabular-nums">Rp{rp(setor.reduce((s, x) => s + x.amount, 0))}</p></Kotak>
        <Kotak><p className="text-13 text-muted-foreground">Saldo {kas?.nama ?? "kas kasir"} di buku</p><p className="mt-1 text-20 font-semibold tabular-nums">{kas ? `Rp${rp(kas.saldo)}` : "belum dipetakan"}</p></Kotak>
      </div>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Kotak judul="Nota">
          <Tabel kolom={["Jam", "Nota", "Bayar", "Total", "Status", "Jurnal"]} angka={[3]}>
            {nota.map((x) => (
              <tr key={x.id}>
                <td className="tabular-nums">{x.soldAt.toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" })}</td>
                <td>{x.notaNo ?? "-"}</td>
                <td className="text-muted-foreground">{((x.payments as { method: string }[]) ?? []).map((p) => p.method).join(" + ")}</td>
                <td className="n">{rp(x.grandTotal)}</td>
                <td className="text-13 text-muted-foreground">{status(x)}</td>
                <td className="text-13">{jurnal.get(x.id) ?? "-"}</td>
              </tr>
            ))}
          </Tabel>
        </Kotak>
        <div className="space-y-4">
          <Kotak judul="Per metode bayar">
            {[...perMetode].map(([m, v]) => <div key={m} className="flex justify-between text-14"><span>{m}</span><span className="tabular-nums">{rp(v)}</span></div>)}
          </Kotak>
          <Kotak judul="Pengeluaran & setoran">
            {keluar.map((x) => <div key={x.id} className="flex justify-between gap-2 text-14"><span className="truncate">{x.category ?? x.description}</span><span className="tabular-nums">{rp(x.amount)}{jurnal.has(x.id) ? "" : " ·"}</span></div>)}
            {setor.map((x) => <div key={x.id} className="flex justify-between text-14"><span>Setor tunai {tglWib(x.depositedAt)}</span><span className="tabular-nums">{rp(x.amount)}</span></div>)}
            {!keluar.length && !setor.length && <p className="text-14 text-muted-foreground">Tidak ada.</p>}
          </Kotak>
        </div>
      </div>
      <Kotak judul="Bukukan hari ini">
        <PostingForm dari={tgl} sampai={tgl} sumber={["JUAL", "BELI", "SETOR"]} balik={`/akuntansi/kasir?cabang=${cab.id}&tgl=${tgl}`} cabang={k} />
        <p className="mt-2 text-13 text-muted-foreground">Nota baru masuk buku setelah ACC Finance (alur lama). Status di tabel menunjukkan posisinya.</p>
      </Kotak>
    </div>
  );
}

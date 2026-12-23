import { requireAuth, assert } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { putuskanKasir } from "@/server/actions/pos-kontrol";
import { bolehPutus } from "@/lib/pos-rules";
import { fmtWIB } from "@/lib/datetime";
import type { DiskonData, ReturData } from "@/server/pos-approval";

const rp = (n: number) => "Rp " + new Intl.NumberFormat("id-ID").format(Math.round(n));
const LIHAT = ["BOSS", "ADMIN", "HEAD_BRANCH", "STOCK_ROOM", "FINANCE"];
const lalu = (ms: number) => new Date(Date.now() - ms);

/** Kontrol kasir: persetujuan diskon/retur (cadangan WA) + hasil tutup shift (kas buta). */
export default async function KontrolKasirPage() {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some((r) => LIHAT.includes(r)));
  // Kepala Cabang hanya cabangnya sendiri.
  const semua = ctx.allRoles.some((r) => r === "BOSS" || r === "ADMIN" || r === "STOCK_ROOM" || r === "FINANCE");
  const where = semua ? {} : { branchId: ctx.branchId ?? "-" };
  const sejak = lalu(30 * 86400_000);
  const [minta, shift, branches] = await Promise.all([
    prisma.posApproval.findMany({ where: { ...where, createdAt: { gte: sejak } }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.posShift.findMany({ where: { ...where, createdAt: { gte: sejak } }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.branch.findMany({ select: { id: true, name: true } }),
  ]);
  const ids = [...new Set([...minta.flatMap((m) => [m.cashierId, m.byUserId]), ...shift.map((s) => s.userId)].filter((x): x is string => !!x))];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true, nickname: true } })).map((u) => [u.id, u.nickname || u.fullName]));
  const cabang = new Map(branches.map((b) => [b.id, b.name]));
  // Non-tunai per tutup kasir (EDC per bank, QRIS, transfer): nota POS cabang itu antara sejak..waktu tutup.
  const nota = shift.length
    ? await prisma.salesReport.findMany({
        where: { photoKey: "", branchId: { in: [...new Set(shift.map((s) => s.branchId))] }, createdAt: { gte: new Date(Math.min(...shift.map((s) => s.sejak.getTime()))) } },
        select: { branchId: true, createdAt: true, payments: true },
      })
    : [];
  const nonTunai = (s: (typeof shift)[number]) => {
    const m = new Map<string, number>();
    for (const r of nota)
      if (r.branchId === s.branchId && r.createdAt >= s.sejak && r.createdAt <= s.createdAt)
        for (const p of r.payments as { method: string; amount: number }[]) if (p.method !== "Tunai" && p.amount > 0) m.set(p.method, (m.get(p.method) ?? 0) + p.amount);
    return [...m].sort(([a], [b]) => a.localeCompare(b));
  };
  const baru = lalu(30 * 60_000).getTime();

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-24 font-bold">Kontrol Kasir</h1>
        <p className="text-14 text-muted-foreground">Diskon &gt; 5% (Owner) dan retur (Stockroom) disetujui lewat balasan WA &quot;setuju&quot;. Tombol di sini cadangan kalau WA tidak masuk.</p>
      </div>

      <section className="space-y-2">
        <h2 className="text-16 font-semibold">Permintaan 30 hari</h2>
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-14">
            <thead><tr className="border-b text-left text-muted-foreground">{["Waktu", "Cabang · kasir", "Permintaan", "Status", ""].map((h) => <th key={h} className="p-3 font-normal">{h}</th>)}</tr></thead>
            <tbody className="[&>tr]:border-b [&>tr:last-child]:border-b-0">
              {minta.map((m) => {
                const d = m.data as DiskonData & ReturData;
                const aktif = m.status === "MENUNGGU" && m.createdAt.getTime() > baru;
                return (
                  <tr key={m.id} className="align-top">
                    <td className="whitespace-nowrap p-3">{fmtWIB(m.createdAt)}</td>
                    <td className="p-3">{cabang.get(m.branchId)} · {users.get(m.cashierId)}</td>
                    <td className="p-3">
                      {m.kind === "LACI" ? (
                        <>Buka laci · {(m.data as { alasan?: string }).alasan}</>
                      ) : m.kind === "DISKON" ? (
                        <>{d.rp ? `Harga khusus ${rp(d.subtotal - d.rp)} (potong ${rp(d.rp)})` : `Diskon ${d.pct}%`} · {d.reason} · belanja {rp(d.subtotal)}</>
                      ) : (
                        <>Retur nota {d.notaNo}: {d.lines.map((l) => `${l.qty}× ${l.name}`).join(", ")} · {d.alasan} · refund {d.method} {rp(d.refund)}</>
                      )}
                    </td>
                    <td className="whitespace-nowrap p-3">
                      {aktif ? "Menunggu" : m.status === "MENUNGGU" ? "Kedaluwarsa" : m.status === "DIPAKAI" ? "Disetujui · dipakai" : m.status === "SETUJU" ? "Disetujui" : "Ditolak"}
                      {m.decidedAt && <span className="block text-12 text-muted-foreground">{m.byPhone ? `WA ${m.byPhone}` : users.get(m.byUserId ?? "")}</span>}
                    </td>
                    <td className="whitespace-nowrap p-3">
                      {aktif && bolehPutus(m.kind, ctx.allRoles) && (
                        <form action={putuskanKasir} className="flex gap-2">
                          <input type="hidden" name="id" value={m.id} />
                          <button name="status" value="SETUJU" className="rounded-md bg-primary px-3 py-1.5 text-primary-foreground">Setujui</button>
                          <button name="status" value="TOLAK" className="rounded-md border px-3 py-1.5">Tolak</button>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!minta.length && <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">Belum ada permintaan.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-16 font-semibold">Tutup kasir (hitung kas buta)</h2>
        <p className="text-12 text-muted-foreground">Sistem = tunai masuk − refund retur tunai (tanpa modal), sejak tutup kasir sebelumnya hari itu. Non-tunai = EDC, QRIS & transfer di periode yang sama.</p>
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-14">
            <thead><tr className="border-b text-left text-muted-foreground">{["Waktu", "Cabang · kasir", "Dihitung", "Sistem", "Selisih", "Non-tunai (EDC/QRIS/transfer)", "Catatan"].map((h) => <th key={h} className="p-3 font-normal">{h}</th>)}</tr></thead>
            <tbody className="[&>tr]:border-b [&>tr:last-child]:border-b-0">
              {shift.map((s) => (
                <tr key={s.id}>
                  <td className="whitespace-nowrap p-3">{fmtWIB(s.createdAt)}</td>
                  <td className="p-3">{cabang.get(s.branchId)} · {users.get(s.userId)}</td>
                  <td className="p-3 tabular-nums">{rp(s.hitung)}</td>
                  <td className="p-3 tabular-nums">{rp(s.sistem)}</td>
                  <td className={`p-3 font-semibold tabular-nums ${s.selisih === 0 ? "text-success" : "text-destructive"}`}>{s.selisih > 0 ? "+" : ""}{rp(s.selisih)}</td>
                  <td className="p-3 text-12">
                    {nonTunai(s).map(([m, n]) => <div key={m} className="whitespace-nowrap">{m}: <span className="tabular-nums">{rp(n)}</span></div>)}
                    {!nonTunai(s).length && "—"}
                  </td>
                  <td className="p-3">{s.catatan ?? "—"}</td>
                </tr>
              ))}
              {!shift.length && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">Belum ada tutup kasir.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

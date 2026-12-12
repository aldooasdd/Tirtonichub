import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/server/db";
import { requireAuth } from "@/server/auth/rbac";
import { ADMIN_ROLES } from "@/lib/roles";
import { dateKeyWIB } from "@/server/attendance/logic";
import { rekapTanggal, tglKey } from "@/server/mesin-senar";
import { AsetClient } from "@/components/aset/aset-client";

const HARI = 86_400_000;
const pct = (n: number | null) => (n == null ? "-" : `${Math.round(n * 1000) / 10}%`);

/** Admin & Bos: manajemen aset + rekap counter mesin senar per cabang. */
export default async function AsetPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const ctx = await requireAuth();
  if (!ctx.allRoles.some((r) => ADMIN_ROLES.includes(r))) redirect("/beranda");
  const tab = (await searchParams).tab === "rekap" ? "rekap" : "aset";
  const tabs = (
    <div className="flex gap-2">
      {[["aset", "Aset"], ["rekap", "Rekap mesin senar"]].map(([k, l]) => (
        <Link key={k} href={k === "aset" ? "/admin/aset" : "/admin/aset?tab=rekap"} className={`rounded-md px-3 py-1.5 text-13 ${tab === k ? "bg-foreground text-background" : "border hover:bg-muted"}`}>{l}</Link>
      ))}
    </div>
  );

  if (tab === "rekap") {
    // Hari D butuh bacaan D+1 → kemarin adalah hari terakhir yang bisa lengkap.
    const hariIni = dateKeyWIB(new Date());
    const tanggal = Array.from({ length: 14 }, (_, i) => tglKey(new Date(hariIni.getTime() - (i + 1) * HARI)));
    const rows = (await Promise.all(tanggal.map(async (t) => (await rekapTanggal(t)).map((r) => ({ t, ...r }))))).flat();
    return (
      <div className="space-y-4">
        <h1 className="text-20 font-semibold">Aset</h1>
        {tabs}
        <p className="text-12 text-muted-foreground">Tarikan per raket = main + cross + knot. Counter akhir = foto saat buka kasir besoknya. Tarikan ulang &gt; 30% atau minus = perlu dicek (WA ke Ridho).</p>
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-13 tabular-nums">
            <thead className="bg-muted/50 text-12 text-muted-foreground">
              <tr>{["Tanggal", "Cabang", "Counter awal", "Counter akhir", "Tarikan mesin", "Raket tercatat", "Tarikan standar", "Tarikan ulang / selisih", "% tarikan ulang", "Estimasi raket dari mesin", "Status"].map((h) => <th key={h} className="px-3 py-2 text-left font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={11} className="px-3 py-6 text-center text-muted-foreground">Belum ada bacaan counter.</td></tr>}
              {rows.map((r) => (
                <tr key={r.t + r.branchId} className="border-t">
                  <td className="px-3 py-2">{r.t.split("-").reverse().join("/")}</td>
                  <td className="px-3 py-2">{r.cabang}<span className="block text-11 text-muted-foreground">{r.mesin.map((m) => m.kode).join(", ")}</span></td>
                  <td className="px-3 py-2">{r.counterAwal}</td>
                  <td className="px-3 py-2">{r.counterAkhir ?? "-"}</td>
                  <td className="px-3 py-2">{r.rekap.status === "BELUM" ? "-" : r.rekap.tarikanMesin}</td>
                  <td className="px-3 py-2">{r.rekap.raket}{r.rekap.tanpaData ? <span className="block text-11 text-amber-700">{r.rekap.tanpaData} tanpa pattern/knot</span> : null}</td>
                  <td className="px-3 py-2">{r.rekap.tarikanStandar}</td>
                  <td className="px-3 py-2">{r.rekap.status === "BELUM" ? "-" : r.rekap.selisih}</td>
                  <td className="px-3 py-2">{pct(r.rekap.persen)}</td>
                  <td className="px-3 py-2">{r.rekap.estimasiRaket ?? "-"}</td>
                  <td className="px-3 py-2">
                    <span className={`rounded px-2 py-0.5 text-12 ${r.rekap.status === "OK" ? "bg-emerald-500/15 text-emerald-700" : r.rekap.status === "PERLU_CEK" ? "bg-red-500/15 text-red-700" : "bg-muted text-muted-foreground"}`}>
                      {r.rekap.status === "OK" ? "OK" : r.rekap.status === "PERLU_CEK" ? "Perlu dicek" : "Belum lengkap"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  const [aset, branches, counters] = await Promise.all([
    prisma.aset.findMany({ orderBy: [{ jenis: "asc" }, { kode: "asc" }] }),
    prisma.branch.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.counterMesin.findMany({ orderBy: { tanggal: "desc" }, distinct: ["asetId"], select: { asetId: true, nilai: true, tanggal: true } }),
  ]);
  const terakhir = new Map(counters.map((c) => [c.asetId, { nilai: c.nilai, tanggal: tglKey(c.tanggal) }]));
  return (
    <div className="space-y-4">
      <h1 className="text-20 font-semibold">Aset</h1>
      {tabs}
      <AsetClient
        branches={branches}
        aset={aset.map((a) => ({ ...a, tglBeli: a.tglBeli ? tglKey(a.tglBeli) : null, profil: a.profil as { digit: number; petunjuk: string } | null, counter: terakhir.get(a.id) ?? null, createdAt: undefined, updatedAt: undefined }))}
      />
    </div>
  );
}

import { notFound } from "next/navigation";
import { requireWms } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { tokoGudang } from "@/server/pos-catalog";
import { userNames } from "@/server/user-names";
import { STATUS_OPN } from "@/lib/wms";
import { OpnameHitung, OpnameProgres } from "@/components/wms/opname";
import { opnameJalan } from "@/server/wms";

const wib = (d: Date | null) => (d ? d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }) : "-");

export default async function OpnameDetail({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireWms();
  const { id } = await params;
  const o = await prisma.opname.findUnique({ where: { id }, include: { items: { orderBy: { nama: "asc" }, select: { id: true, sku: true, nama: true, harga: true, sistem: true, fisik: true, dihitung: true } } } });
  if (!o) notFound();
  const [toko, nama] = await Promise.all([tokoGudang(), userNames([o.dibuatBy, o.disetujuiBy])]);
  const st = STATUS_OPN[o.status];
  // Progres penerapan (latar belakang): barang selisih vs gerak OPNAME yang sudah tercatat.
  const perlu = o.items.filter((x) => x.fisik !== x.sistem && (o.cakupan === "SEMUA" || x.dihitung)).length;
  const gerak = o.status === "DISETUJUI" ? await prisma.stokGerak.groupBy({ by: ["gagal"], where: { refType: "OPNAME", refId: o.no }, _count: true }) : [];
  const masuk = gerak.reduce((n, g) => n + g._count, 0);
  const gagal = gerak.find((g) => g.gagal)?._count ?? 0;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-24 font-semibold">Opname {o.no}</h1>
        <span className={`rounded px-2 py-0.5 text-12 ${st?.cls}`}>{st?.label ?? o.status}</span>
      </div>
      <p className="text-14 text-muted-foreground">
        {toko.find((t) => t.id === o.branchId)?.label ?? "?"} · {o.cakupan === "SEMUA" ? "Semua barang cabang (yang tidak dihitung = 0)" : "Sebagian (hanya yang di-scan)"} · dibuat {nama(o.dibuatBy)} {wib(o.createdAt)}
        {o.disetujuiAt && ` · disetujui ${nama(o.disetujuiBy)} ${wib(o.disetujuiAt)}`}
        {o.catatan && ` · ${o.catatan}`}
      </p>
      {o.status === "DISETUJUI" && <OpnameProgres id={o.id} no={o.no} perlu={perlu} masuk={masuk} gagal={gagal} jalan={opnameJalan(o.id)} bolehLanjut={ctx.allRoles.some((r) => r === "BOSS" || r === "ADMIN")} />}
      <OpnameHitung id={o.id} status={o.status} cakupan={o.cakupan} rows={o.items} asing={(o.asing as { epc: string; alasan: string }[] | null) ?? []} bolehSetuju={ctx.allRoles.some((r) => r === "BOSS" || r === "ADMIN")} />
    </div>
  );
}

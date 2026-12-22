// Data Rekap Penjualan 1 hari (WIB): dipakai Finance (bisa edit/hapus) & Kepala Cabang (lihat saja).
import { prisma } from "@/server/db";
import type { NotaRow } from "@/components/sales/penjualan-table";

const HARI = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
function fmtTgl(key: string) {
  const d = new Date(key + "T00:00:00Z");
  return `${HARI[d.getUTCDay()]} ${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
type Pay = { method: string; amount: number };
type Item = { name: string; qty: number; price: number; total: number; note: string | null };

export const hariIniWIB = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

/** Nota disetujui 1 hari WIB + tanda dicek Finance. tgl = "YYYY-MM-DD" (WIB), default hari ini. */
export async function rekapNotas(tglRaw?: string): Promise<{ tgl: string; notas: NotaRow[] }> {
  const tgl = /^\d{4}-\d{2}-\d{2}$/.test(tglRaw ?? "") ? tglRaw! : hariIniWIB();
  const mulai = new Date(`${tgl}T00:00:00+07:00`);
  const sampai = new Date(mulai.getTime() + 86_400_000);
  const [reports, dicekRow] = await Promise.all([
    prisma.salesReport.findMany({
      where: { approvedAt: { not: null }, soldAt: { gte: mulai, lt: sampai } },
      orderBy: { soldAt: "desc" },
    }),
    prisma.akSetting.findUnique({ where: { key: "penjualan:dicek" } }),
  ]);
  const dicek = new Set<string>(dicekRow ? (JSON.parse(dicekRow.value) as string[]) : []);
  // ponytail: "cash" ditandai bila ada metode bayar mengandung tunai/cash.
  const notas: NotaRow[] = reports.map((r) => {
    const items = (Array.isArray(r.items) ? r.items : []) as Item[];
    const pays = (Array.isArray(r.payments) ? r.payments : []) as Pay[];
    const isCash = pays.some((p) => /tunai|cash/i.test(p.method || ""));
    const wib = new Date(r.soldAt.getTime() + 7 * 3600_000);
    const dateKey = wib.toISOString().slice(0, 10);
    return {
      id: r.id,
      dateKey,
      tgl: fmtTgl(dateKey),
      customer: r.phone ? "0" + r.phone.replace(/^62/, "") : r.customer || "-",
      branch: r.branchName || (r.channel === "online" ? "Online" : "-"),
      saluran: r.channel === "online" ? "Online" : "Offline",
      grandTotal: r.grandTotal,
      photoKey: r.photoKey,
      productPhotoKeys: r.productPhotoKeys,
      dicek: dicek.has(r.id),
      items: items.map((it) => {
        const jual = it.total ?? it.price * (it.qty || 1);
        return { name: it.name || "-", qty: it.qty || 1, jual, cash: isCash ? jual : 0 };
      }),
      edit: {
        notaNo: r.notaNo ?? "",
        soldAt: wib.toISOString().slice(0, 16),
        customer: r.customer ?? "",
        salesman: r.salesman ?? "",
        employee: r.employee ?? "",
        subtotal: r.subtotal,
        total: r.total,
        grandTotal: r.grandTotal,
        items: items.map((it) => ({ name: it.name ?? "", qty: it.qty || 1, price: it.price || 0, total: it.total ?? 0, note: it.note ?? null })),
        payments: pays.map((p) => ({ method: p.method || "", amount: p.amount || 0 })),
      },
    };
  });
  return { tgl, notas };
}

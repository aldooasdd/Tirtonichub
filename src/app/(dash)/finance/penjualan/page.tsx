import { requireFinance } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { PenjualanTable } from "@/components/sales/penjualan-table";

const HARI = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
function fmtTgl(key: string) {
  const d = new Date(key + "T00:00:00Z");
  return `${HARI[d.getUTCDay()]} ${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

type Pay = { method: string; amount: number };
type Item = { name: string; qty: number; price: number; total: number; note: string | null };

export default async function FinancePenjualanPage() {
  await requireFinance();
  // Hanya yang sudah disetujui (offline di-ACC Kepala Cabang; online auto).
  const reports = await prisma.salesReport.findMany({
    where: { approvedAt: { not: null } },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  // satu kartu per nota + total per nota. Cash = nota dibayar tunai.
  // ponytail: "cash" ditandai bila ada metode bayar mengandung tunai/cash.
  const notas = reports.map((r) => {
    const items = (Array.isArray(r.items) ? r.items : []) as Item[];
    const pays = (Array.isArray(r.payments) ? r.payments : []) as Pay[];
    const isCash = pays.some((p) => /tunai|cash/i.test(p.method || ""));
    const wib = new Date(r.soldAt.getTime() + 7 * 3600_000);
    const dateKey = wib.toISOString().slice(0, 10); // WIB
    return {
      id: r.id,
      dateKey,
      tgl: fmtTgl(dateKey),
      // Identitas nota = nomor telepon (untuk poin member). Tampil bentuk 0xxx; fallback nama lama.
      customer: r.phone ? "0" + r.phone.replace(/^62/, "") : r.customer || "-",
      branch: r.branchName || (r.channel === "online" ? "Online" : "-"),
      saluran: r.channel === "online" ? "Online" : "Offline",
      grandTotal: r.grandTotal,
      photoKey: r.photoKey,
      productPhotoKeys: r.productPhotoKeys,
      items: items.map((it) => {
        const jual = it.total ?? it.price * (it.qty || 1); // total net eksplisit (0 utk diskon 100%) dihormati
        return { name: it.name || "-", qty: it.qty || 1, jual, cash: isCash ? jual : 0 };
      }),
      // data mentah utk edit
      edit: {
        notaNo: r.notaNo ?? "",
        soldAt: wib.toISOString().slice(0, 16), // datetime-local (WIB)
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

  // Online = semua pesanan Shopee / Tokopedia / tirtonic.com yang dibayar (tidak batal), per tanggal pesan.
  // Nota online input Admin yang sama dengan pesanan (no. pesanan, atau tanggal + total sama) tidak dihitung dobel.
  const NAMA: Record<string, string> = { SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia", WEBSITE: "Website" };
  const mps = await prisma.marketplaceOrder.findMany({
    where: { status: { notIn: ["UNPAID", "CANCELLED", "IN_CANCEL", "PENDING", "WAITING_PAYMENT", "EXPIRED", "FAILED"] }, orderedAt: { gte: new Date(Date.now() - 62 * 86_400_000) } },
    orderBy: { orderedAt: "desc" },
    take: 3000,
  });
  const mpRows = mps.map((o) => {
    const dateKey = new Date(o.orderedAt.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
    const items = (Array.isArray(o.items) ? o.items : []) as { name?: string; qty?: number; price?: number }[];
    return {
      id: `mp:${o.id}`,
      dateKey,
      tgl: fmtTgl(dateKey),
      customer: o.recipient || o.buyer || "-",
      branch: NAMA[o.platform] ?? o.platform,
      saluran: "Online",
      grandTotal: o.total,
      photoKey: "",
      items: items.map((it) => ({ name: it.name || "-", qty: it.qty || 1, jual: (it.price ?? 0) * (it.qty || 1), cash: 0 })),
      edit: { notaNo: o.orderSn, soldAt: "", customer: "", salesman: "", employee: "", subtotal: 0, total: 0, grandTotal: 0, items: [], payments: [] },
      mp: `${NAMA[o.platform] ?? o.platform} ${o.orderSn}`,
    };
  });
  const sn = new Set(mps.map((o) => o.orderSn));
  const tglTotal = new Set(mpRows.map((r) => `${r.dateKey}|${r.grandTotal}`));
  const manual = notas.filter((n) => n.saluran !== "Online" || !(sn.has(n.edit.notaNo) || tglTotal.has(`${n.dateKey}|${n.grandTotal}`)));

  return <PenjualanTable notas={[...manual, ...mpRows]} />;
}

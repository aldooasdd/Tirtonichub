import { NextResponse } from "next/server";
import { requireAuth, assert } from "@/server/auth/rbac";
import { logActivity } from "@/server/activity-log";
import { api, semuaHalaman } from "@/server/produk-accurate";

// Unduh riwayat Pemindahan Barang Accurate (CSV ; untuk Excel), satu baris per barang. Hanya Boss/Admin.
// /api/accurate/pemindahan?dari=2026-01-01&sampai=2026-11-30[&gudang=solo]
export const maxDuration = 300;

type Doc = { id: number; number?: string };
type Det = {
  number?: string; transDate?: string; itemTransferType?: string; description?: string;
  warehouse?: { name?: string }; referenceWarehouse?: { name?: string }; branch?: { name?: string };
  createdBy?: string | { name?: string }; approvalStatus?: string;
  detailItem?: { item?: { no?: string; name?: string; upcNo?: string }; quantity?: number; itemUnit?: { name?: string }; detailName?: string }[];
};

const sel = (v: unknown) => {
  const s = String(v ?? "");
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const tglAcc = (iso: string) => iso.split("-").reverse().join("/"); // YYYY-MM-DD → dd/MM/yyyy
const nama = (v: unknown) => (typeof v === "string" ? v : (v as { name?: string } | undefined)?.name ?? "");

export async function GET(req: Request) {
  const ctx = await requireAuth();
  assert(ctx.allRoles.some((r) => r === "BOSS" || r === "ADMIN"));
  if (!process.env.ACCURATE_API_TOKEN || !process.env.ACCURATE_SIGNATURE_SECRET) return new NextResponse("API Accurate belum diatur.", { status: 503 });
  const q = new URL(req.url).searchParams;
  const dari = q.get("dari") ?? "", sampai = q.get("sampai") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dari) || !/^\d{4}-\d{2}-\d{2}$/.test(sampai)) return new NextResponse("Pakai ?dari=YYYY-MM-DD&sampai=YYYY-MM-DD", { status: 400 });
  const gudang = (q.get("gudang") ?? "").toLowerCase();

  try {
    const f = `filter.transDate.op=BETWEEN&filter.transDate.val[0]=${encodeURIComponent(tglAcc(dari))}&filter.transDate.val[1]=${encodeURIComponent(tglAcc(sampai))}`;
    const docs = await semuaHalaman<Doc>(`/item-transfer/list.do?fields=id,number&${f}`);
    const head = ["Tanggal", "No. Pemindahan", "Jenis", "Gudang", "Gudang rujukan", "Cabang", "Kode barang", "Barcode", "Nama barang", "Jumlah", "Satuan", "Keterangan", "Dibuat oleh", "Status"];
    const rows: string[] = [];
    for (const doc of docs) {
      const d = (await api<Det>(`/item-transfer/detail.do?id=${doc.id}`)).d;
      const g1 = d.warehouse?.name ?? "", g2 = d.referenceWarehouse?.name ?? "";
      if (gudang && !`${g1} ${g2}`.toLowerCase().includes(gudang)) continue;
      for (const it of d.detailItem ?? []) {
        rows.push([d.transDate, d.number ?? doc.number, d.itemTransferType, g1, g2, d.branch?.name, it.item?.no, it.item?.upcNo, it.item?.name ?? it.detailName, it.quantity, it.itemUnit?.name, d.description, nama(d.createdBy), d.approvalStatus].map(sel).join(";"));
      }
    }
    await logActivity({ ...ctx }, { action: "accurate_pemindahan_unduh", entity: "Accurate", entityId: `${dari}..${sampai}${gudang ? `:${gudang}` : ""}`, after: { dokumen: docs.length, baris: rows.length } });
    return new NextResponse("\uFEFF" + [head.join(";"), ...rows].join("\n"), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="pemindahan-accurate-${dari}_${sampai}${gudang ? `-${gudang}` : ""}.csv"` },
    });
  } catch (e) {
    return new NextResponse(`Gagal membaca Accurate: ${e instanceof Error ? e.message : "error"}\nBila 403/scope: centang izin "Pemindahan Barang - lihat" di Area Developer Accurate → Aplikasi Tirtonichub.`, { status: 502 });
  }
}

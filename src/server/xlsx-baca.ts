import "server-only";
import ExcelJS from "exceljs";
import type { Sel } from "@/lib/pos-harga";

const sel = (v: ExcelJS.CellValue): Sel =>
  v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "object" ? ("result" in v ? ((v.result as Sel) ?? null) : "richText" in v ? v.richText.map((x) => x.text).join("") : "text" in v ? String(v.text) : null) : (v as Sel);

/** Sheet pertama .xlsx → baris sel. null = bukan file Excel. */
export async function bacaXlsx(f: File): Promise<Sel[][] | null> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load((await f.arrayBuffer()) as ArrayBuffer);
  } catch {
    return null;
  }
  const rows: Sel[][] = [];
  wb.worksheets[0]?.eachRow({ includeEmpty: true }, (r) => {
    const v = r.values as ExcelJS.CellValue[];
    rows.push(Array.from({ length: v.length }, (_, i) => sel(v[i])));
  });
  return rows;
}

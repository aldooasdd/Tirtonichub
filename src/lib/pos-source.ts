// Kasir /pos: stok selalu diambil dari cabang kasir sendiri (tidak boleh dari cabang lain).
// Stok cabang sendiri kurang → barang tidak bisa dijual (minta barang ke gudang dulu),
// kecuali stiker RFID-nya ter-scan (barang fisik ada) atau jasa.
export type BranchStock = { branchId: string | null; label: string; stock: number; mine: boolean };
export type Source = { from: string | null; tie: string[] | null };

export function pickSource(stocks: BranchStock[]): Source {
  return { from: stocks.find((s) => s.mine && s.branchId)?.branchId ?? null, tie: null };
}

/** Stok cabang sendiri kurang untuk qty ini → sisa stok (angka); cukup / tak terpetakan → null. */
export function stokKurang(l: { sku: string; stocks: BranchStock[]; qty: number; epcs: string[] }): number | null {
  if (l.sku.startsWith("JASA-") || l.epcs.length >= l.qty) return null;
  const mine = l.stocks.find((s) => s.mine && s.branchId);
  return mine && mine.stock < l.qty ? Math.max(0, mine.stock) : null;
}

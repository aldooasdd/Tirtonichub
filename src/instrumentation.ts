// Dipanggil sekali saat server Next.js menyala. Menjalankan tugas notifikasi push Studio tiap menit
// (jadwal syuting pagi 07.00 WIB, gabungan barang masuk). Matikan dengan PUSH_JOBS=0 di .env.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.PUSH_JOBS === "0") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return; // jangan jalan saat next build
  const g = globalThis as { __pushTimer?: ReturnType<typeof setInterval> };
  if (g.__pushTimer) return;
  const { pushTick } = await import("./server/push/jobs");
  setTimeout(() => void pushTick(), 15_000).unref(); // susulan cepat setelah restart
  g.__pushTimer = setInterval(() => void pushTick(), 60_000);
  g.__pushTimer.unref();

  // Sinkron Shopee/Tokopedia otomatis tiap 10 menit (order, dana cair; produk tiap jam).
  const { autoSyncTick } = await import("./server/marketplace/sync");
  setTimeout(() => void autoSyncTick(), 60_000).unref();
  setInterval(() => void autoSyncTick(), 10 * 60_000).unref();

  // Indeks foto Produk Master (cari barang lewat foto di Pasangkan Tag): foto baru dihitung tiap 6 jam.
  const { sinkronFoto } = await import("./server/foto-mirip");
  setTimeout(() => void sinkronFoto(), 3 * 60_000).unref();
  setInterval(() => void sinkronFoto(), 6 * 3600_000).unref();

  // Pindah barang: ringkasan permintaan ke tim WMS + pengingat "Mengetahui" / barang di jalan, tiap 2 jam.
  const { pindahTick } = await import("./server/pindah-barang");
  setInterval(() => void pindahTick(), 2 * 3600_000).unref();

  // Produk Accurate (API Token): cek tiap jam, sinkron bila terakhir > 12 jam lalu.
  const { sinkronBilaPerlu } = await import("./server/produk-accurate");
  setTimeout(() => void sinkronBilaPerlu(), 5 * 60_000).unref();
  setInterval(() => void sinkronBilaPerlu(), 3600_000).unref();
}

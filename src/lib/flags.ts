// Saklar fitur. Matikan tanpa hapus kode.
// Absen aktif: jam masuk & telat/alpa dihitung dari jadwal Shift hari itu.
export const ABSEN_ON = true;
// Produk Master → marketplace (ubah stok/harga, aktif/nonaktif, tambah/edit produk). Mati = hanya lihat.
// Dimatikan 2026-11-09 (user rapikan Produk Master), dinyalakan lagi 2026-11-09 atas permintaan user ("dibuat live").
export const PRODUK_KE_MARKETPLACE = true;
export const PRODUK_OFF_MSG = "Perubahan produk ke Shopee, Tokopedia & Blibli sedang dimatikan.";
// Tirtonic.com ikut Produk Master: ubah nama/stok/harga di Produk Master langsung dikirim ke web.
// Terpisah dari PRODUK_KE_MARKETPLACE (Shopee/Tokopedia tetap mati). Dinyalakan 2026-11-09 atas permintaan user.
export const WEB_IKUT_PRODUK_MASTER = true;
// Harga tirtonic.com belum ikut sinkron (2026-11-17 user: "harga jangan dulu singkron"). Stok & nama tetap terkirim.
export const WEB_HARGA = false;
// SKU tidak dikirim ke Shopee & Tokopedia (2026-12-21 user: "gak write sku, cuma stok varian"). SKU tetap tersimpan di Hub.
export const SKU_KE_MARKETPLACE = false;
// Stop tulis ke Shopee, Tokopedia & Blibli (2027-01-01 user: "jangan nulis shopee sama tokopedia", "blibli juga jangan" — stok lama Hub muncul lagi di MP).
export const TULIS_MARKETPLACE = false;
/** Boleh kirim perubahan produk ke platform ini? */
export const bolehUbah = (platform: string) =>
  platform !== "WEBSITE" ? PRODUK_KE_MARKETPLACE && TULIS_MARKETPLACE : PRODUK_KE_MARKETPLACE || (platform === "WEBSITE" && WEB_IKUT_PRODUK_MASTER);

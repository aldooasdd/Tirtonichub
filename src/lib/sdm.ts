// SDM++: roadmap materi per role + workflow sistem (Hub, POS, tirtonic.com). Gaya roadmap.sh.
// ponytail: isi statis di kode (materi di sdm-materi.ts); pindah ke DB kalau materi mulai sering diubah non-programmer.
import type { RoleCode } from "./roles";

export type SdmRole = "semua" | "sales" | "os" | "lead" | "wms" | "finance" | "studio" | "hr";
export const SDM_ROLES: { key: SdmRole; label: string; roles: RoleCode[] }[] = [
  { key: "semua", label: "Semua karyawan", roles: [] },
  { key: "sales", label: "Sales toko", roles: ["SALES", "KASIR_UJI"] },
  { key: "os", label: "Order Specialist", roles: ["ORDER_SPECIALIST"] },
  { key: "lead", label: "Head Branch", roles: ["HEAD_BRANCH"] },
  { key: "wms", label: "WMS & Stock Room", roles: ["WMS", "STOCK_ROOM", "WMS_UJI"] },
  { key: "finance", label: "Finance", roles: ["FINANCE", "FINANCE_UJI"] },
  { key: "studio", label: "Tirtonic Studio", roles: ["MEDIA"] },
  { key: "hr", label: "HR", roles: ["HR"] },
];
export const sdmRoleDari = (r: RoleCode): SdmRole => SDM_ROLES.find((x) => x.roles.includes(r))?.key ?? "sales";

export { ROADMAP, MATERI_PRODUK, MATERI_SOP, type Topik, type Jenis } from "./sdm-materi";

// ---------- Workflow sistem ----------
export type Sistem = "Tirtonic Hub" | "Tirtonic POS" | "tirtonic.com";
export type Langkah = { siapa: SdmRole[]; teks: string; menu?: string };
export type Workflow = { id: string; sistem: Sistem; judul: string; ringkas: string; langkah: Langkah[]; salah?: string[] };

export const WORKFLOW: Workflow[] = [
  {
    id: "pesanan-online", sistem: "Tirtonic Hub", judul: "Pesanan online sampai dikirim", ringkas: "Marketplace & tirtonic.com → cabang penyiap → nota → packing.",
    langkah: [
      { siapa: ["os"], teks: "Pesanan masuk otomatis ke Hub (Kelola Pesanan) & notifikasi grup WA + foto tiap produk.", menu: "Kelola Pesanan" },
      { siapa: ["os", "lead"], teks: "Balas pesan utama di grup dengan nama cabang, atau balas foto produk untuk memisah per produk." },
      { siapa: ["sales", "lead"], teks: "Nota muncul di POS cabang itu → Nota online → cetak.", menu: "POS → Nota online" },
      { siapa: ["sales", "wms"], teks: "Ambil barang, packing, tempel label." },
      { siapa: ["os"], teks: "Atur pengiriman & resi; pantau sampai selesai.", menu: "Kelola Pesanan" },
    ],
    salah: ["Tidak membalas grup → nota tidak muncul di POS mana pun.", "Hanya membalas satu foto produk → produk lain di pesanan yang sama masih tanpa cabang."],
  },
  {
    id: "transaksi-pos", sistem: "Tirtonic POS", judul: "Transaksi kasir", ringkas: "Dari scan barang sampai nota & stok terpotong.",
    langkah: [
      { siapa: ["sales"], teks: "Pilih sales yang melayani (masuk bonus)." },
      { siapa: ["sales"], teks: "Scan barcode / RFID atau cari nama. Cek stok cabang." },
      { siapa: ["sales"], teks: "Isi no. WA pelanggan (wajib)." },
      { siapa: ["sales", "lead"], teks: "Diskon >5% atau harga khusus → minta persetujuan Owner lewat WA." },
      { siapa: ["sales"], teks: "Bayar: Tunai / EDC / Transfer / QRIS / Split → nota tercetak & terkirim." },
      { siapa: [], teks: "Sistem: stok Hub cabang terpotong, stok marketplace & web ikut menyesuaikan." },
    ],
    salah: ["Salah pilih sales → bonus masuk ke orang lain.", "Menjual barang yang stoknya cabang lain tanpa minta pindah barang."],
  },
  {
    id: "tutup-kasir", sistem: "Tirtonic POS", judul: "Tutup kasir", ringkas: "Akhir shift: kas buta & rekap.",
    langkah: [
      { siapa: ["sales"], teks: "Tekan Tutup kasir, hitung uang laci, isi angka (angka sistem tidak ditampilkan)." },
      { siapa: [], teks: "Sistem: rekap EDC/QRIS/transfer terkirim otomatis." },
      { siapa: ["lead", "finance"], teks: "Cek selisih di Tutup Kasir / Daily Sales.", menu: "Tutup Kasir" },
    ],
  },
  {
    id: "pindah-barang", sistem: "Tirtonic Hub", judul: "Pindah barang antar cabang", ringkas: "Permintaan toko → kirim per dus QR → terima → Accurate otomatis.",
    langkah: [
      { siapa: ["sales"], teks: "POS → Menu → Minta barang ke gudang (barang, qty, alasan)." },
      { siapa: ["wms"], teks: "Permintaan Barang → Kirim dari cabang X → isi dus, kurir, ongkir → cetak label QR per dus.", menu: "WMS → Permintaan" },
      { siapa: ["sales", "wms"], teks: "Cabang penerima scan QR dus + foto dus → terima." },
      { siapa: ["lead"], teks: "Kepala cabang asal & tujuan tap Mengetahui (cabang tanpa kepala → Direksi)." },
      { siapa: [], teks: "Sistem: stok Hub pindah, tag RFID pindah cabang, Accurate TRANSFER_OUT/IN lewat gudang Transit." },
    ],
    salah: ["Mencatat Pemindahan Barang manual di Accurate → stok dobel."],
  },
  {
    id: "produk-baru", sistem: "Tirtonic Hub", judul: "Produk baru masuk", ringkas: "Tambah produk → modal Finance → stok → tag RFID.",
    langkah: [
      { siapa: ["wms"], teks: "Produk Accurate → Tambah produk: nama, varian, harga jual, barcode, stok awal per cabang, foto.", menu: "Produk Accurate" },
      { siapa: ["wms"], teks: "Harga modal boleh dikosongkan bila belum tahu." },
      { siapa: ["finance"], teks: "Isi harga modal di Modal Produk → stok yang tertahan masuk ke Accurate.", menu: "Modal Produk" },
      { siapa: ["wms", "os"], teks: "Pasangkan Tag: scan barcode → tempel & tulis stiker RFID (sementara semua masuk Jogja).", menu: "Pasangkan Tag" },
    ],
    salah: ["Menambah barang langsung di Accurate tanpa Hub → tidak muncul rapi di POS & web."],
  },
  {
    id: "edit-stok", sistem: "Tirtonic Hub", judul: "Koreksi stok", ringkas: "Edit stok per gudang → Penyesuaian Persediaan Accurate.",
    langkah: [
      { siapa: ["wms", "lead"], teks: "Produk Accurate → Edit stok di baris produk → isi angka per gudang.", menu: "Produk Accurate" },
      { siapa: [], teks: "Sistem: membuat Penyesuaian Persediaan di Accurate per cabang. Bila modal belum ada, menunggu Finance." },
    ],
  },
  {
    id: "checkout-web", sistem: "tirtonic.com", judul: "Belanja di tirtonic.com", ringkas: "Checkout pembeli → bayar → pesanan TIRT-… di Hub.",
    langkah: [
      { siapa: [], teks: "Pembeli checkout, pilih kurir, bayar (QRIS/VA lewat Midtrans)." },
      { siapa: [], teks: "Sistem: pesanan TIRT-… masuk Hub, notifikasi grup WA, konversi dikirim ke GA4/Ads." },
      { siapa: ["os", "lead"], teks: "Tentukan cabang penyiap di grup (lihat workflow Pesanan online)." },
      { siapa: ["studio"], teks: "Pastikan harga & stok produk web benar (produk harga Rp0 = bisa terbeli gratis)." },
    ],
    salah: ["Produk web tanpa harga → pembeli hanya bayar ongkir."],
  },
  {
    id: "pesanan-chat", sistem: "tirtonic.com", judul: "Pesanan dari chat", ringkas: "Inbox → link pesanan → transfer kode unik → cek.",
    langkah: [
      { siapa: ["os"], teks: "Di Inbox, buat pesanan untuk pelanggan → kirim link tirtonic.com/o/{kode}.", menu: "Inbox" },
      { siapa: [], teks: "Pembeli mengisi alamat & transfer dengan nominal kode unik." },
      { siapa: ["finance"], teks: "Cek Transfer: cocokkan mutasi dengan kode unik.", menu: "Cek Transfer" },
      { siapa: ["os"], teks: "Pesanan lanjut seperti pesanan online biasa." },
    ],
  },
  {
    id: "pre-order", sistem: "Tirtonic Hub", judul: "Pre-order", ringkas: "Listing PO → pesanan PO → barang tiba → kirim.",
    langkah: [
      { siapa: ["os"], teks: "Produk Shopee Pre-Order → Export sebagai PO → tayang di tirtonic.com." },
      { siapa: ["os"], teks: "Pantau semua transaksi PO di halaman Pre-Order.", menu: "Pre-Order" },
      { siapa: ["wms"], teks: "Barang tiba → terima di WMS → kabari OS." },
      { siapa: ["os"], teks: "Kabari pembeli & proses pengiriman." },
    ],
  },
  {
    id: "refund-web", sistem: "Tirtonic Hub", judul: "Refund website", ringkas: "Pembatalan/retur pesanan web.",
    langkah: [
      { siapa: ["os"], teks: "Ajukan refund di Refund Website dengan alasan.", menu: "Refund Website" },
      { siapa: ["finance"], teks: "Proses pengembalian dana & tandai selesai." },
    ],
  },
  {
    id: "pengajuan", sistem: "Tirtonic Hub", judul: "Pengajuan karyawan", ringkas: "Cuti, lembur, reimburse, kasbon.",
    langkah: [
      { siapa: ["semua"], teks: "Menu Pengajuan → pilih jenis → isi & kirim.", menu: "Pengajuan" },
      { siapa: ["hr"], teks: "Pengajuan Masuk → setujui / tolak.", menu: "Pengajuan Masuk" },
      { siapa: ["finance"], teks: "Kasbon & reimburse yang disetujui masuk payroll." },
    ],
  },
];


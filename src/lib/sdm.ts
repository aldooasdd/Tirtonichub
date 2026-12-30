// SDM++: roadmap materi per role + workflow sistem (Hub, POS, tirtonic.com). Gaya roadmap.sh.
// ponytail: isi statis di kode (draft v1, perlu dicek Store Lead); pindah ke DB kalau materi mulai sering diubah non-programmer.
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

export type Topik = { id: string; judul: string; isi: string[]; sub?: Topik[] };
const t = (id: string, judul: string, isi: string[], sub?: Topik[]): Topik => ({ id, judul, isi, sub });

// ---------- Bank materi (ditulis sekali, dipakai di banyak roadmap) ----------
const TENIS101 = t("tenis101", "Tenis 101", ["Dasar yang wajib dipahami semua orang Tirtonic sebelum bicara produk."], [
  t("lapangan", "Jenis lapangan", ["Hard court (semen/akrilik): paling umum di Indonesia, sol cepat aus → butuh sol awet.", "Clay (tanah liat): licin, pola sol herringbone/zig-zag penuh supaya grip & tanah tidak menempel.", "Rumput sintetis/karpet: sol rata atau ber-bintil kecil.", "All-court / omni: satu sepatu untuk banyak lapangan, pilihan aman untuk pemula."]),
  t("level", "Level pemain", ["Pemula: butuh nyaman & memaafkan kesalahan (raket ringan, head besar).", "Menengah: mulai cari kontrol & spin.", "Lanjut/turnamen: spek spesifik (berat, balance, pola senar), sering ganti senar."]),
  t("istilah", "Istilah dasar", ["Forehand, backhand, serve, volley, baseline, net.", "Topspin = bola berputar ke depan, jatuh lebih cepat. Slice = putaran ke belakang, bola rendah.", "Pemain baseline (main dari belakang) vs serve-and-volley (maju ke net)."]),
]);

const SEPATU = t("sepatu", "Sepatu tenis", ["Produk paling mahal & paling sering ditanya. Salah rekomendasi = retur."], [
  t("sepatu-court", "Pilih sesuai lapangan", ["Tanya dulu: main di lapangan apa, seminggu berapa kali.", "Hard court rutin → sepatu dengan sol tebal & garansi sol (mis. seri durable).", "Clay → versi Clay dari model yang sama (nama ada 'Clay')."]),
  t("sepatu-fit", "Ukuran & fit", ["Ukuran tiap merek beda. Selalu tanya ukuran sepatu yang biasa dipakai + mereknya.", "Kaki lebar → cari varian Wide atau model dengan toe box lega.", "Tenis = gerak ke samping: tumit harus terkunci, ujung jari ada ruang ±0,5–1 cm.", "Kalau ragu antara 2 ukuran, sarankan coba keduanya di toko."]),
  t("sepatu-tipe", "Tipe sepatu", ["Speed/ringan: untuk pemain lincah, lebih cepat aus.", "Stability/support: untuk pemain baseline & yang sering sliding, lebih berat tapi awet.", "Comfort/cushion: untuk pemula & pemain rekreasi."]),
  t("sepatu-laris", "Model yang ada di toko", ["Lihat Produk Accurate di Hub untuk stok tiap cabang.", "Kenali minimal 5 model terlaris per merek (Asics, Yonex, Mizuno, Adidas, dll): untuk siapa, kelebihannya, pembandingnya."]),
]);

const RAKET = t("raket", "Raket", ["Spek menentukan cocok/tidaknya raket untuk pemain."], [
  t("raket-spek", "Membaca spek", ["Berat (unstrung): <285 g ringan, 285–305 g menengah, >305 g berat.", "Head size: 95–98 sq in = kontrol, 100 = seimbang, 102+ = power & memaafkan.", "Balance: head light (HL) = lincah & kontrol, head heavy (HH) = power.", "Stiffness (RA): tinggi = power tapi getaran ke lengan lebih besar; rendah = nyaman."]),
  t("raket-level", "Cocok untuk siapa", ["Pemula/anak: ringan, head besar. Raket junior sesuai tinggi badan (21–26 inci).", "Menengah: 285–300 g, head 100.", "Lanjut: 300 g+, head 95–98, pola senar rapat (18x20) untuk kontrol.", "Keluhan tennis elbow → sarankan raket lebih lentur + senar lembut."]),
  t("raket-grip", "Ukuran grip", ["Grip size G1–G4 (Eropa) / 4 1/8–4 1/2 (AS). Kebanyakan dewasa Asia G2.", "Lebih baik grip sedikit kecil lalu ditambah overgrip, daripada kebesaran."]),
]);

const SENAR = t("senar", "Senar & jasa senar", ["Senar = mesin raket. Jasa senar = pemasukan rutin & alasan pelanggan balik."], [
  t("senar-jenis", "Jenis senar", ["Polyester: kaku, kontrol & spin, cepat kehilangan tension → untuk pemain kuat yang sering ganti senar.", "Multifilament: lembut & nyaman, ramah lengan.", "Synthetic gut: murah, serba bisa, untuk pemula.", "Natural gut: paling nyaman & mahal.", "Hybrid: dua jenis senar (mis. poly di main, multi di cross)."]),
  t("senar-tension", "Tension", ["Tension rendah = lebih power & nyaman. Tinggi = lebih kontrol.", "Ikuti rentang yang tertulis di raket.", "Senar poly sebaiknya diganti rutin walau belum putus (tension sudah turun)."]),
  t("senar-jasa", "Alur jasa senar", ["Catat raket, senar, tension, & nama/WA pelanggan.", "Jasa senar masuk nota POS (item jasa).", "Mesin senar punya counter per cabang (Counter Mesin Senar di Hub)."]),
]);

const BOLA = t("bola", "Bola & aksesoris", ["Barang kecil yang paling sering jadi upsell."], [
  t("bola-jenis", "Bola", ["Stage 3/2/1 = bola transisi anak (lebih lambat & lembut). Stage 3 paling lambat.", "Bola dewasa: Championship/Extra Duty (hard court), Regular Duty (clay/indoor).", "Isi 4 per tabung, isi 12 per pak/karton."]),
  t("aksesoris", "Aksesoris", ["Overgrip/grip, dampener, kaos kaki tenis, wristband, tas raket.", "Setiap jual raket → tawarkan senar + overgrip. Setiap jual sepatu → tawarkan kaos kaki."]),
]);

const CARA_JUAL = t("cara-jual", "Cara menjual", ["Pengetahuan produk baru berguna kalau dipakai dengan cara yang benar."], [
  t("gali", "Gali kebutuhan", ["Tanya: level main, lapangan, seberapa sering, keluhan dengan alat sekarang, budget.", "Dengarkan dulu, jangan langsung tunjuk barang termahal."]),
  t("rekomendasi", "Rekomendasi 1 + 1", ["Beri 1 pilihan utama yang paling cocok + 1 alternatif (lebih murah atau lebih tinggi).", "Jelaskan alasannya dengan bahasa pembeli, bukan sekadar spek."]),
  t("upsell", "Upsell yang masuk akal", ["Sepatu + kaos kaki. Raket + senar + overgrip. Bola isi 12 untuk yang rutin main.", "POS memberi saran barang pelengkap di keranjang: pakai."]),
  t("keberatan", "Menjawab keberatan", ["'Kemahalan' → bandingkan umur pakai / garansi / kenyamanan.", "'Mau pikir dulu' → simpan WA pelanggan (wajib di nota), kirim info lanjutan."]),
]);

const SOP_POS = t("sop-pos", "SOP kasir (POS)", ["Semua transaksi toko lewat Tirtonic POS."], [
  t("pos-transaksi", "Transaksi", ["Pilih sales (bonus masuk ke sales yang dipilih).", "Scan barcode / RFID / cari nama. Cek label stok cabang di bawah nama barang.", "No. WA pelanggan wajib.", "Diskon (F2) sampai 5% bebas; di atas itu wajib persetujuan Owner lewat WA.", "Bayar (F4): Tunai, Debit/Kredit EDC (pilih bank), Transfer, QRIS, atau Split."]),
  t("pos-tahan", "Tahan & nota online", ["Tahan (F8) untuk menyimpan keranjang sementara melayani pembeli lain.", "Nota online = pesanan marketplace/web yang ditugaskan ke cabang ini: cetak lalu packing."]),
  t("pos-tutup", "Tutup kasir", ["Hitung uang laci tanpa melihat angka sistem (kas buta).", "Rekap EDC/QRIS/transfer terkirim otomatis."]),
  t("pos-minta", "Minta barang cabang lain", ["Menu POS → Minta barang ke gudang → WMS memproses pindah barang."]),
]);

const SOP_ONLINE = t("sop-online", "SOP pesanan online", ["Marketplace (Shopee, Tokopedia, TikTok, Blibli) & tirtonic.com."], [
  t("online-cabang", "Tentukan cabang penyiap", ["Setiap pesanan masuk → notifikasi di grup WA + foto tiap produk.", "Balas pesan utama dengan nama cabang (Jogja/Solo/Semarang) → seluruh pesanan ke cabang itu.", "Balas foto produk tertentu → hanya produk itu ke cabang itu (pesanan dipisah).", "Tanpa balasan, nota TIDAK muncul di POS mana pun."]),
  t("online-inbox", "Inbox & chat", ["Inbox Hub menggabungkan WA, IG & chat marketplace.", "Bot malam membalas 21.00–09.00; pagi cek ulang chat yang dibalas bot.", "Pesanan dari chat: buat link tirtonic.com/o/{kode}, pembeli transfer dengan kode unik."]),
  t("online-po", "Pre-order", ["Halaman Pre-Order: semua transaksi PO + produk PO.", "Pastikan estimasi tiba disampaikan ke pembeli."]),
  t("online-status", "Status WA", ["10 konten per OS per hari dari menu Status WA."]),
]);

const SOP_STOK = t("sop-stok", "SOP stok & gudang", ["Stok yang benar = tidak ada jual barang kosong."], [
  t("stok-produk", "Produk baru", ["Produk Accurate → Tambah produk: varian, harga, barcode, stok awal per cabang.", "Harga modal boleh kosong: stok ditahan sampai Finance mengisi di Modal Produk.", "Setelah ada di Accurate → Pasangkan Tag RFID (sementara semua tag masuk Jogja)."]),
  t("stok-edit", "Edit stok", ["Produk Accurate → Edit stok per gudang → otomatis jadi Penyesuaian Persediaan di Accurate.", "Jangan input penyesuaian manual lagi di Accurate (dobel)."]),
  t("stok-pindah", "Pindah barang", ["Permintaan dari POS → WMS → kirim per dus dengan label QR → penerima scan QR + foto dus.", "Kepala cabang asal & tujuan tap Mengetahui.", "Jangan catat Pemindahan Barang manual di Accurate (sudah otomatis)."]),
  t("stok-opname", "Opname & Cek SKU", ["Stock opname dari menu WMS.", "Cek SKU: konfirmasi barang yang SKU-nya ragu dengan scan barcode."]),
]);

const SOP_FINANCE = t("sop-finance", "SOP Finance", ["Uang masuk/keluar & harga modal."], [
  t("fin-modal", "Modal Produk", ["Isi harga modal untuk produk baru yang stoknya tertahan. Setelah diisi, stok masuk ke Accurate."]),
  t("fin-kas", "Daily & monthly sales", ["Cek Daily Sales & Tutup Kasir tiap cabang.", "Cek Transfer untuk pembayaran transfer/kode unik."]),
  t("fin-refund", "Refund & retur", ["Refund Website diproses bersama OS.", "Retur Shopee: cek dana dan barang kembali."]),
  t("fin-payroll", "Payroll", ["Gaji bulanan, kasbon via ACC, telat proporsional, payslip."]),
]);

const SOP_STUDIO = t("sop-studio", "SOP Studio", ["Konten yang menjual produk yang benar-benar ada di toko."], [
  t("studio-produk", "Produk Master & web", ["Foto & deskripsi produk di Produk Master; produk web baru langsung tayang di tirtonic.com."]),
  t("studio-konten", "Konten & iklan", ["Status WA, Instagram, Banner Layar POS, Iklan."]),
]);

const SOP_HR = t("sop-hr", "SOP HR", ["Orang, jadwal, & aturan."], [
  t("hr-jadwal", "Jadwal & pengajuan", ["Jadwal Kerja bulanan, Pengajuan Masuk (cuti, lembur, reimburse, kasbon)."]),
  t("hr-rekrut", "Rekrutmen & onboarding", ["Karyawan baru wajib menyelesaikan roadmap SDM++ perannya di minggu pertama."]),
]);

const LEAD = t("lead", "Memimpin toko", ["Head Branch bertanggung jawab atas stok, kasir, & kemampuan tim."], [
  t("lead-kontrol", "Kontrol harian", ["Cek Tutup Kasir & selisih kas.", "Pastikan nota online cabang tercetak & terkirim hari itu.", "Tap Mengetahui untuk setiap pindah barang."]),
  t("lead-tim", "Membimbing tim", ["Pantau progres SDM++ tiap sales. Jadikan sales terkuat di tiap kategori sebagai buddy."]),
]);

const DASAR = t("dasar", "Dasar Tirtonic", ["Kenali sistem yang dipakai sehari-hari."], [
  t("dasar-hub", "Tirtonic Hub", ["Satu aplikasi untuk semua: absen, pengajuan, notifikasi, lapor, produk, pesanan.", "Menu yang muncul sesuai role yang aktif."]),
  t("dasar-lapor", "Lapor & notifikasi", ["Ada masalah sistem/operasional → menu Lapor.", "Notifikasi penting juga dikirim lewat WA Tirtonichub."]),
]);

export const ROADMAP: Record<SdmRole, { judul: string; ringkas: string; bagian: Topik[] }> = {
  semua: { judul: "Semua karyawan", ringkas: "Dasar wajib untuk siapa pun di Tirtonic.", bagian: [DASAR, TENIS101] },
  sales: { judul: "Sales toko", ringkas: "Dari dasar tenis sampai menjual dengan percaya diri.", bagian: [DASAR, TENIS101, SEPATU, RAKET, SENAR, BOLA, CARA_JUAL, SOP_POS] },
  os: { judul: "Order Specialist", ringkas: "Menjawab chat dengan tepat & memproses pesanan online tanpa salah.", bagian: [DASAR, TENIS101, SEPATU, RAKET, SENAR, BOLA, SOP_ONLINE, SOP_POS] },
  lead: { judul: "Head Branch", ringkas: "Semua materi sales + kontrol toko & tim.", bagian: [DASAR, TENIS101, SEPATU, RAKET, SENAR, BOLA, CARA_JUAL, SOP_POS, SOP_STOK, LEAD] },
  wms: { judul: "WMS & Stock Room", ringkas: "Stok benar di semua cabang & semua channel.", bagian: [DASAR, TENIS101, SOP_STOK, SOP_ONLINE] },
  finance: { judul: "Finance", ringkas: "Modal, kas, refund, & payroll.", bagian: [DASAR, TENIS101, SOP_FINANCE] },
  studio: { judul: "Tirtonic Studio", ringkas: "Konten yang akurat untuk produk yang ada.", bagian: [DASAR, TENIS101, SEPATU, RAKET, SOP_STUDIO] },
  hr: { judul: "HR", ringkas: "Jadwal, pengajuan, & onboarding.", bagian: [DASAR, TENIS101, SOP_HR] },
};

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

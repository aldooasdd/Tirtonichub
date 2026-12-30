// SDM++ materi (gaya roadmap.sh): tiap topik = ringkasan, kata kunci, poin penting, bab (kenapa penting, langkah, contoh),
// kesalahan umum, contoh percakapan, contoh barang di toko (otomatis dari katalog lewat `cari`), checklist.
// ponytail: statis di kode (draft v3, perlu dicek Store Lead). Merek/seri hanya yang ada stoknya di toko (cek 31 Des 2026).
import type { SdmRole } from "./sdm";

/** inti = wajib (kotak gelap), saran = disarankan (kuning), opsional = boleh dilewati (abu). */
export type Jenis = "inti" | "saran" | "opsional";
export type Bab = { h: string; isi: string[] };
export type Topik = {
  id: string; judul: string; j: Jenis; r: string;
  k?: string[]; isi?: string[]; bab?: Bab[]; salah?: string[];
  dialog?: [string, string][]; // [siapa, kalimat]
  cari?: string[]; // kata di nama barang Accurate → contoh barang di toko
  c?: string[]; sub?: Topik[];
};
type Opsi = Omit<Topik, "id" | "judul" | "sub" | "j"> & { j?: Jenis };
const t = (id: string, judul: string, o: Opsi, sub?: Topik[]): Topik => ({ id, judul, j: o.j ?? "inti", ...o, sub });

// ================= Dasar =================
const DASAR = t("dasar", "Dasar Tirtonic", {
  r: "Tirtonic adalah toko tenis dengan 3 cabang (Jogja, Solo, Semarang), toko online di marketplace, dan tirtonic.com. Semua pekerjaan dicatat di Tirtonic Hub supaya stok, uang, dan pesanan selalu cocok.",
  k: ["Tirtonic Hub", "Tirtonic POS", "tirtonic.com", "Accurate", "3 cabang"],
  bab: [
    { h: "Kenapa penting", isi: ["Satu barang bisa dijual di toko, Shopee, Tokopedia, dan web sekaligus. Kalau satu orang mencatat di luar sistem, stok di semua tempat jadi salah dan pembeli bisa membeli barang yang sudah habis."] },
    { h: "Alur besar", isi: ["Barang masuk → dicatat di Hub (Produk Accurate) → tampil di POS, marketplace, dan web.", "Barang terjual di mana pun → stok Hub berkurang → semua channel ikut berkurang.", "Uang masuk → dicatat Finance → laporan harian dan bulanan."] },
  ],
  c: ["Sebutkan 3 cabang Tirtonic dan cabang tempat kamu bekerja", "Jelaskan beda Tirtonic Hub, Tirtonic POS, dan tirtonic.com", "Jelaskan kenapa semua transaksi wajib lewat sistem", "Tahu ke mana melapor kalau sistem bermasalah"],
}, [
  t("dasar-hub", "Tirtonic Hub", {
    r: "Aplikasi internal untuk semua karyawan. Menu yang muncul mengikuti role yang sedang aktif.",
    k: ["Beranda", "Pengajuan", "Notifikasi", "Lapor", "Ganti role", "SDM++"],
    bab: [
      { h: "Langkah", isi: ["Buka tirtonichub.com, login dengan akun sendiri.", "Lihat Beranda untuk pengumuman dan jadwal.", "Punya lebih dari satu role? Klik kapsul akun di kiri bawah → ganti role.", "Pengajuan (cuti, lembur, reimburse, kasbon) lewat menu Pengajuan."] },
    ],
    salah: ["Meminjam akun teman: semua aktivitas tercatat atas nama pemilik akun.", "Membiarkan akun tetap login di komputer umum."],
    c: ["Bisa login dan ganti role", "Bisa menemukan menu Pengajuan dan Lapor", "Bisa membuka notifikasi terbaru"],
  }),
  t("dasar-sistem", "Sistem yang dipakai", {
    r: "Hub = data dan pekerjaan, POS = kasir toko, tirtonic.com = toko online sendiri, Accurate = pembukuan dan stok resmi.",
    k: ["POS", "Marketplace", "Accurate", "Stok Hub", "GOWA (WA internal)"],
    bab: [
      { h: "Peran tiap sistem", isi: ["Tirtonic POS: transaksi toko, nota online, tutup kasir.", "Marketplace: Shopee, Tokopedia/TikTok Shop, Blibli. Pesanannya masuk otomatis ke Hub.", "tirtonic.com: toko online milik sendiri. Pesanan berkode TIRT-…", "Accurate: pembukuan resmi. Hub mengirim data ke Accurate otomatis, jangan input dobel."] },
      { h: "Stok", isi: ["Stok yang tampil di kasir = stok Hub per cabang.", "Nama barang dan harga dari Produk Accurate."] },
    ],
    c: ["Jelaskan dari mana stok di kasir diambil", "Sebutkan marketplace tempat Tirtonic berjualan", "Jelaskan arti kode pesanan TIRT-"],
  }),
  t("dasar-lapor", "Lapor & etika data", {
    j: "saran",
    r: "Ada yang salah di sistem atau operasional, laporkan lewat menu Lapor dengan foto atau screenshot.",
    k: ["Lapor", "Screenshot", "Data pelanggan", "Password", "OTP"],
    bab: [
      { h: "Laporan yang bagus", isi: ["Apa yang terjadi, di halaman mana, jam berapa.", "Screenshot layar.", "Apa yang seharusnya terjadi."] },
      { h: "Etika data", isi: ["Data pelanggan (nomor WA, alamat) hanya untuk keperluan pesanan.", "Jangan kirim password atau kode OTP ke siapa pun, termasuk yang mengaku atasan."] },
    ],
    c: ["Pernah membuat laporan lewat menu Lapor", "Tahu data apa yang tidak boleh dibagikan"],
  }),
]);

const TENIS101 = t("tenis101", "Tenis 101", {
  r: "Dasar permainan tenis supaya bisa ngobrol nyambung dengan pembeli: jenis lapangan, level pemain, dan istilah.",
  k: ["Hard court", "Clay", "Pemula", "Menengah", "Lanjut", "Topspin", "Slice"],
  bab: [{ h: "Kenapa penting", isi: ["Pembeli lebih percaya pada sales yang paham permainannya. Hampir semua rekomendasi produk berawal dari 2 hal: lapangan dan level pemain."] }],
  c: ["Jelaskan 3 jenis lapangan dan pengaruhnya ke sepatu", "Bisa menebak level pemain dari 3 pertanyaan", "Jelaskan arti topspin dan slice"],
}, [
  t("lapangan", "Jenis lapangan", {
    r: "Jenis lapangan menentukan sol sepatu, jenis bola, dan seberapa cepat barang aus.",
    k: ["Hard court", "Clay", "Rumput sintetis", "All-court"],
    bab: [
      { h: "Hard court", isi: ["Semen atau akrilik, paling umum di Indonesia.", "Permukaan kasar: sol cepat aus, perlu sol awet dan bantalan yang baik untuk lutut.", "Bola: Extra Duty (bulu lebih tebal, tahan lama di permukaan kasar)."] },
      { h: "Clay", isi: ["Tanah liat, licin, pemain sering sliding.", "Sol pola zig-zag/herringbone penuh supaya grip dan tanah tidak menempel.", "Bola: Regular Duty."] },
      { h: "Rumput sintetis / karpet", isi: ["Sol rata atau ber-bintil kecil. Sol clay juga sering dipakai."] },
      { h: "All-court", isi: ["Satu sepatu untuk banyak lapangan. Aman untuk pemula yang belum tahu akan main di mana."] },
    ],
    salah: ["Menjual sepatu clay ke pemain hard court rutin: sol cepat habis.", "Lupa bertanya lapangan sebelum merekomendasikan."],
    c: ["Sebutkan lapangan yang paling umum di kota cabangmu", "Jelaskan kenapa pemain hard court perlu sol awet", "Jelaskan beda bola Extra Duty dan Regular Duty"],
  }),
  t("level", "Level pemain", {
    r: "Rekomendasi selalu mulai dari level pemain, bukan dari harga.",
    k: ["Pemula", "Rekreasi", "Menengah", "Lanjut/turnamen", "Junior"],
    bab: [
      { h: "Ciri tiap level", isi: ["Pemula: baru mulai atau main sesekali, belum bisa reli panjang.", "Rekreasi: rutin seminggu 1–2x untuk olahraga.", "Menengah: rutin 2–3x, bisa reli, mulai cari kontrol dan spin.", "Lanjut: latihan rutin, ikut turnamen, punya preferensi spek, sering ganti senar.", "Junior: anak-anak, alat menyesuaikan tinggi badan."] },
      { h: "3 pertanyaan untuk menebak level", isi: ["Sudah berapa lama main tenis?", "Seminggu berapa kali?", "Sudah ikut turnamen atau latihan dengan pelatih?"] },
    ],
    c: ["Tanyakan 3 hal untuk menebak level pemain", "Beri contoh kebutuhan alat pemula vs lanjut"],
  }),
  t("istilah", "Istilah dasar", {
    j: "saran",
    r: "Istilah yang sering dipakai pembeli.",
    k: ["Forehand", "Backhand", "Serve", "Volley", "Baseline", "Topspin", "Slice", "Sweet spot"],
    bab: [
      { h: "Pukulan", isi: ["Forehand: pukulan sisi tangan dominan. Backhand: sisi sebaliknya (satu atau dua tangan).", "Serve: pukulan pembuka. Volley: memukul bola sebelum memantul, biasanya di dekat net."] },
      { h: "Putaran bola", isi: ["Topspin: bola berputar ke depan, melambung lalu jatuh cepat. Pemain topspin suka raket dan senar spin.", "Slice: putaran ke belakang, bola rendah dan melayang."] },
      { h: "Lain-lain", isi: ["Baseline player: main dari garis belakang. Serve-and-volley: sering maju ke net.", "Sweet spot: titik di senar dengan pukulan paling enak. Head besar = sweet spot lebih luas."] },
    ],
    c: ["Jelaskan istilah sweet spot ke pembeli awam", "Jelaskan kenapa pemain topspin butuh senar khusus"],
  }),
]);

// ================= Produk =================
const SEPATU = t("sepatu", "Sepatu tenis", {
  r: "Produk paling mahal dan paling sering ditanya. Salah rekomendasi ukuran atau tipe = retur dan pembeli kecewa.",
  k: ["Lapangan", "Ukuran", "Lebar kaki", "Speed", "Stability", "Cushion", "Garansi sol"],
  bab: [
    { h: "4 pertanyaan wajib", isi: ["Main di lapangan apa?", "Seminggu berapa kali?", "Ukuran sepatu sehari-hari berapa, merek apa?", "Kaki termasuk lebar atau ramping?"] },
    { h: "Kenapa sepatu tenis, bukan sepatu lari", isi: ["Tenis banyak gerak ke samping. Sepatu lari empuk tapi tidak menahan gerak samping, berisiko keseleo.", "Sol sepatu tenis lebih tebal dan awet untuk gesekan lapangan."] },
  ],
  c: ["Rekomendasikan sepatu dari 4 pertanyaan", "Jelaskan beda sepatu speed dan stability", "Tahu merek mana yang ukurannya cenderung kecil", "Jelaskan kenapa sepatu lari tidak cocok untuk tenis"],
}, [
  t("sepatu-court", "Pilih sesuai lapangan", {
    r: "Pertanyaan pertama selalu: main di lapangan apa dan seminggu berapa kali. Dua jawaban ini sudah mempersempit pilihan jadi setengahnya.",
    k: ["Hard court", "Clay", "All-court", "Frekuensi"],
    isi: ["Hard court rutin (3x+/minggu): sol tebal dan awet, pilih seri stability.", "Clay: pilih versi Clay dari model yang sama (nama ada kata 'Clay').", "Main jarang (≤1x/minggu): entry level sudah cukup, lebih hemat."],
    bab: [
      { h: "Kenapa penting", isi: ["Sol hard court di lapangan clay: licin dan tanah menempel.", "Sol clay di hard court: bintil cepat habis, umur sepatu jauh lebih pendek.", "Pemain 3x/minggu di hard court bisa menghabiskan sol entry level dalam 2–3 bulan."] },
      { h: "Cara membedakan sol", isi: ["Sol hard court/all-court: kombinasi pola, bagian depan biasanya ada pola melingkar untuk berputar.", "Sol clay: pola zig-zag penuh dari depan sampai belakang.", "Lihat nama barang: versi clay ditulis 'Clay', versi hard court sering ditulis 'HC'."] },
      { h: "Langkah di toko", isi: ["Tanya lapangan dan frekuensi.", "Cari model di Katalog toko, cek ada versi Clay atau tidak.", "Tunjukkan sol sepatu ke pembeli sambil menjelaskan bedanya."] },
    ],
    salah: ["Menawarkan versi Clay hanya karena stok versi biasa habis tanpa menjelaskan bedanya.", "Tidak bertanya frekuensi main, langsung menawarkan yang paling mahal."],
    dialog: [["Sales", "Biasa main di lapangan apa, kak?"], ["Pembeli", "Lapangan semen di GOR, seminggu 3 kali."], ["Sales", "Berarti butuh sol yang awet. Yang ini seri stability, solnya tebal dan biasanya lebih tahan lama untuk hard court."]],
    cari: ["Clay", "Resolution", "Barricade"],
    c: ["Bisa memilih antara versi biasa dan versi Clay", "Bisa menunjukkan beda pola sol hard court dan clay", "Tahu arti kode HC di nama sepatu", "Bisa menjelaskan kenapa frekuensi main memengaruhi pilihan"],
  }),
  t("sepatu-fit", "Ukuran & fit", {
    r: "Ukuran tiap merek berbeda. Tenis banyak gerak ke samping, jadi tumit harus terkunci dan kaki tidak bergeser di dalam sepatu.",
    k: ["Ukuran EU/US", "Wide", "Toe box", "Tumit terkunci"],
    isi: ["Tanya ukuran sepatu sehari-hari dan mereknya.", "Ujung jari: sisakan ±0,5–1 cm (kira-kira lebar ibu jari).", "Asics dan Nike cenderung pas/kecil: ragu → coba naik setengah nomor.", "Ragu di antara 2 ukuran: minta pembeli mencoba keduanya."],
    bab: [
      { h: "Cara cek fit di toko", isi: ["Minta pembeli memakai kaos kaki olahraga, bukan kaos kaki tipis.", "Ikat tali sampai lubang paling atas.", "Tekan ujung sepatu: harus ada ruang ±1 jari.", "Minta pembeli bergerak ke samping dan jinjit: tumit tidak boleh terangkat.", "Tanya bagian samping kaki: sesak atau tidak."] },
      { h: "Kaki lebar", isi: ["Pilih varian Wide (mis. Gel-Dedicate Wide).", "Yonex Power Cushion dan Mizuno cenderung lega di depan.", "New Balance punya lebar 2E/4E di beberapa model.", "Hindari model yang dikenal sempit seperti Nike Vapor."] },
      { h: "Ukuran online", isi: ["Pembeli online: tanya ukuran sepatu merek yang sama yang pernah dipakai, atau panjang kaki dalam cm.", "Kirim tabel ukuran merek terkait sebelum checkout."] },
    ],
    salah: ["Mengikuti ukuran yang diminta tanpa mencoba: kekecilan → retur.", "Menyarankan ukuran kebesaran supaya 'lega': kaki bergeser, lecet, dan bisa cedera."],
    dialog: [["Sales", "Biasa pakai sepatu ukuran berapa, kak? Mereknya apa?"], ["Pembeli", "42 Adidas."], ["Sales", "Asics ini cenderung kecil, coba 42,5 dulu ya. Coba jalan ke samping, tumitnya naik atau tidak?"]],
    cari: ["Wide", "Power Cushion"],
    c: ["Bisa mengukur sisa ruang di ujung jari", "Bisa mengecek tumit terkunci dengan gerak samping", "Sebutkan 3 pilihan untuk kaki lebar", "Tahu merek yang ukurannya cenderung kecil"],
  }),
  t("sepatu-tipe", "Tipe sepatu", {
    r: "Hampir semua sepatu tenis masuk salah satu dari 3 tipe: speed, stability, atau cushion.",
    k: ["Speed", "Stability", "Cushion/Comfort"],
    bab: [
      { h: "Speed", isi: ["Ringan dan rendah, untuk pemain lincah yang banyak bergerak cepat.", "Lebih cepat aus dan kurang menopang.", "Contoh: Asics Solution Speed, Nike Vapor, Adidas Ubersonic, Yonex AD Accel."] },
      { h: "Stability", isi: ["Lebih berat tapi menopang dan awet. Untuk pemain baseline dan yang sering sliding.", "Contoh: Asics Gel-Resolution, Adidas Barricade, Nike GP Challenge."] },
      { h: "Cushion / Comfort", isi: ["Empuk, untuk pemula, rekreasi, dan pemain berbadan besar.", "Contoh: Asics Gel-Dedicate/Gel-Challenger, Yonex Power Cushion."] },
    ],
    salah: ["Menjual sepatu speed ke pemain berbadan besar yang main 4x seminggu: cepat rusak dan kurang menopang."],
    cari: ["Solution", "Vapor", "Ubersonic", "Resolution", "Barricade", "Dedicate"],
    c: ["Beri contoh 1 model untuk tiap tipe dari stok toko", "Jelaskan untung-rugi sepatu speed", "Rekomendasikan tipe untuk pemain berbadan besar"],
  }),
  t("sepatu-rawat", "Perawatan & garansi", {
    j: "opsional",
    r: "Saran perawatan membuat pembeli puas lebih lama dan percaya pada toko.",
    k: ["Jangan dijemur langsung", "Garansi sol", "Pakai khusus lapangan"],
    bab: [{ h: "Tips untuk pembeli", isi: ["Pakai sepatu tenis hanya untuk main tenis supaya sol awet.", "Keringkan dengan diangin-anginkan, jangan dijemur di bawah matahari langsung (lem bisa lepas).", "Lepas tali sebelum dicuci, jangan masuk mesin cuci.", "Beberapa seri punya garansi sol dari pabrik; cek kartu di dus."] }],
    c: ["Bisa memberi 3 tips perawatan sepatu", "Tahu cara mengecek kartu garansi di dus"],
  }),
]);

const SEPATU_MEREK = t("sepatu-merek", "Sepatu per merek", {
  j: "saran",
  r: "Seri yang ada di toko dan cocok untuk siapa. Stok per ukuran ada di Katalog toko.",
  k: ["Asics", "Nike", "Adidas", "Mizuno", "Yonex", "Lacoste", "K-Swiss", "New Balance", "Head"],
  c: ["Sebutkan 1 seri stability dan 1 seri speed dari tiap merek besar", "Tahu seri mana yang cocok untuk kaki lebar"],
}, [
  t("sm-asics", "Asics", {
    r: "Merek sepatu tenis terlaris di toko. Pilihan lengkap dari entry level sampai pro.",
    k: ["Gel-Resolution", "Solution Speed", "Court FF", "Gel-Dedicate", "Gel-Challenger", "Court Slide", "Gel-Game"],
    bab: [
      { h: "Seri atas (performa)", isi: ["Gel-Resolution (X): andalan baseline. Sangat stabil, sol awet, ada versi Clay. Pilihan aman untuk main 3x+/minggu.", "Solution Speed / Solution Swift FF: ringan dan cepat untuk pemain lincah. Kurang awet dibanding Resolution.", "Court FF: seri Novak. Fit ketat dan responsif, untuk menengah-lanjut."] },
      { h: "Seri menengah & entry", isi: ["Gel-Challenger: entry-menengah, stabil, nilai terbaik untuk rekreasi rutin.", "Gel-Dedicate: entry level nyaman dan terjangkau. Ada versi Wide.", "Court Slide / Gel-Game: entry dan junior."] },
      { h: "Ukuran", isi: ["Asics cenderung pas/kecil. Ragu → coba naik setengah nomor."] },
    ],
    dialog: [["Pembeli", "Bedanya Resolution sama Solution Speed apa?"], ["Sales", "Resolution lebih stabil dan awet, cocok kalau main di belakang dan sering. Solution Speed lebih ringan, enak buat yang suka bergerak cepat."]],
    cari: ["Asics"],
    c: ["Bandingkan Gel-Resolution dan Solution Speed dalam 2 kalimat", "Rekomendasikan Asics untuk pemula dengan budget terbatas", "Tahu Asics yang punya versi Wide"],
  }),
  t("sm-nike", "Nike", {
    r: "Vapor untuk kecepatan, GP Challenge untuk stabilitas.",
    k: ["Vapor 12", "Vapor Pro 3", "GP Challenge", "HC", "M/W"],
    bab: [
      { h: "Seri", isi: ["Vapor 12 / Vapor Pro 3: ringan, cepat, profil rendah. Vapor 12 versi atas, Vapor Pro versi harga menengah.", "GP Challenge (1.5 / Pro): lebih stabil dan empuk dari Vapor, untuk baseline."] },
      { h: "Membaca nama", isi: ["HC = hard court. M = pria, W = wanita. Kode seperti FV5552-125 = kode warna/artikel."] },
      { h: "Fit", isi: ["Vapor dikenal sempit. Kaki lebar → arahkan ke GP Challenge atau merek lain."] },
    ],
    cari: ["Nike"],
    c: ["Jelaskan arti kode HC, M, dan W", "Tahu kenapa Vapor kurang cocok kaki lebar", "Bandingkan Vapor dan GP Challenge"],
  }),
  t("sm-adidas", "Adidas", {
    r: "Barricade untuk awet, Ubersonic untuk ringan, GameCourt untuk pemula.",
    k: ["Barricade", "Ubersonic", "Avaflash", "Defiant Speed", "GameCourt", "CourtJam"],
    bab: [{ h: "Seri", isi: ["Barricade: paling stabil dan awet di Adidas, untuk pemain berat/baseline.", "Ubersonic: sangat ringan, upper seperti kaus kaki.", "Avaflash: ringan dan nyaman, harga menengah.", "Defiant Speed: ringan dan responsif.", "GameCourt / CourtJam: entry level untuk pemula dan rekreasi."] }],
    cari: ["Adidas"],
    c: ["Rekomendasikan 1 Adidas untuk pemula dan 1 untuk pemain berat", "Jelaskan karakter Ubersonic"],
  }),
  t("sm-mizuno", "Mizuno", {
    r: "Last Jepang yang cenderung lega di depan, cocok kaki Asia.",
    k: ["Wave Exceed", "Wave Enforce", "Break Shot"],
    bab: [{ h: "Seri", isi: ["Wave Exceed: ringan dan cepat.", "Wave Enforce: stabil untuk baseline.", "Break Shot: entry level yang awet."] }],
    cari: ["Mizuno"],
    c: ["Tahu kapan menyarankan Mizuno", "Bedakan Wave Exceed dan Wave Enforce"],
  }),
  t("sm-yonex", "Yonex", {
    r: "Bantalan Power Cushion dan toe box lebar.",
    k: ["Power Cushion", "AD Accel"],
    bab: [{ h: "Seri", isi: ["Power Cushion: empuk dan lebar, cocok kaki lebar dan pemain yang mementingkan kenyamanan.", "AD Accel: ringan dan cepat dengan bantalan Power Cushion+."] }],
    cari: ["Yonex"],
    c: ["Jelaskan kelebihan Yonex untuk kaki lebar"],
  }),
  t("sm-lain", "Lacoste, K-Swiss, New Balance, Head", {
    j: "opsional",
    r: "Merek pelengkap dengan karakter masing-masing.",
    k: ["Lacoste AG-LT", "K-Swiss Ultrashot", "New Balance 2E", "Head Sprint", "Head Revolt"],
    bab: [{ h: "Seri", isi: ["Lacoste AG-LT: ringan dan kontrol.", "K-Swiss Ultrashot / Hypercourt: stabil, awet, bantalan nyaman.", "New Balance: beberapa model ada lebar 2E/4E.", "Head Sprint (ringan) dan Revolt (stabil)."] }],
    cari: ["Lacoste", "K-Swiss", "New Balance", "Sepatu Head"],
    c: ["Sebutkan merek yang punya pilihan lebar 2E"],
  }),
]);

const RAKET = t("raket", "Raket", {
  r: "Spek raket menentukan cocok atau tidaknya untuk pemain. Pelajari cara membaca label di leher raket.",
  k: ["Berat", "Head size", "Balance", "Stiffness (RA)", "Pola senar", "Grip size"],
  bab: [{ h: "Pertanyaan wajib", isi: ["Sudah berapa lama main? Raket sekarang apa?", "Ada keluhan siku/bahu?", "Lebih suka power (bola kencang dengan mudah) atau kontrol (arah bola tepat)?"] }],
  c: ["Baca label raket dan jelaskan artinya ke pembeli", "Rekomendasikan raket untuk pemula, menengah, dan lanjut", "Tahu raket apa untuk keluhan tennis elbow"],
}, [
  t("raket-spek", "Membaca spek", {
    r: "Empat angka utama di label raket: berat, head size, balance, stiffness. Ditambah pola senar.",
    k: ["Unstrung", "sq in", "HL/HH", "RA", "16x19", "18x20"],
    bab: [
      { h: "Berat (tanpa senar)", isi: ["<285 g ringan: mudah diayun, cocok pemula dan anak remaja.", "285–305 g menengah: paling banyak dipakai.", ">305 g berat: stabil dan bertenaga, butuh tenaga."] },
      { h: "Head size", isi: ["95–98 sq in: kontrol, sweet spot kecil.", "100 sq in: seimbang, paling umum.", "102+ sq in: power dan memaafkan pukulan meleset."] },
      { h: "Balance & stiffness", isi: ["Head light (HL): lincah dan kontrol. Head heavy (HH): power.", "Stiffness (RA) tinggi (>68): power, getaran lebih besar ke lengan. Rendah (<64): nyaman."] },
      { h: "Pola senar", isi: ["16x19 (terbuka): spin dan power.", "18x20 (rapat): kontrol, senar lebih awet."] },
    ],
    salah: ["Menyarankan raket berat ke pemula karena 'lebih bagus'.", "Menyarankan raket kaku ke pemain yang mengeluh siku."],
    cari: ["Raket"],
    c: ["Jelaskan beda head 98 dan 100", "Jelaskan arti RA tinggi", "Jelaskan beda pola 16x19 dan 18x20", "Baca label 1 raket di toko dengan benar"],
  }),
  t("raket-level", "Cocok untuk siapa", {
    r: "Petakan spek ke level pemain.",
    k: ["Pemula", "Menengah", "Lanjut", "Junior", "Tennis elbow"],
    bab: [
      { h: "Peta cepat", isi: ["Pemula: 260–285 g, head 100–105.", "Menengah: 285–300 g, head 100.", "Lanjut: 300 g+, head 95–98, sering pola 18x20.", "Junior: panjang 19–26 inci sesuai tinggi anak (makin tinggi, makin panjang)."] },
      { h: "Keluhan lengan (tennis elbow)", isi: ["Raket lentur (RA rendah), sedikit lebih berat dan head light.", "Senar lembut (multifilament), tension lebih rendah.", "Sarankan konsultasi pelatih/dokter kalau sakitnya berat."] },
    ],
    cari: ["Junior", "Raket"],
    c: ["Rekomendasikan raket untuk anak 8 tahun", "Rekomendasikan raket untuk pemain menengah", "Jelaskan solusi untuk keluhan siku"],
  }),
  t("raket-grip", "Ukuran grip", {
    j: "saran",
    r: "Grip yang salah ukuran membuat lengan cepat lelah.",
    k: ["G1–G4", "4 1/8–4 1/2", "Overgrip"],
    bab: [{ h: "Cara memilih", isi: ["Kebanyakan dewasa Asia pakai G2.", "Genggam raket: harus ada celah selebar jari telunjuk antara ujung jari dan telapak tangan.", "Lebih baik grip sedikit kecil lalu ditambah overgrip daripada kebesaran."] }],
    c: ["Bisa memilih grip size untuk pembeli", "Tahu cara mengecek grip dengan genggaman"],
  }),
]);

const RAKET_MEREK = t("raket-merek", "Raket per merek", {
  j: "saran",
  r: "Lini raket yang ada di toko. Selalu cek label berat, head size, dan balance.",
  k: ["Head", "Yonex", "Babolat", "Wilson", "Solinco", "Dunlop", "Prince"],
  c: ["Sebutkan lini power, spin, dan kontrol dari tiap merek besar"],
}, [
  t("rm-head", "Head", { r: "Lini lengkap dari junior sampai pro.", k: ["Speed", "Extreme", "Gravity", "Boom", "Junior"], bab: [{ h: "Lini", isi: ["Speed: serba bisa, kontrol dan power seimbang (seri Sinner).", "Extreme: spin, head 100, pola terbuka.", "Gravity: kontrol dan feel, head besar, lentur, head light.", "Boom: power dan nyaman, mudah untuk menengah.", "Junior (Paw, Jannik): raket anak."] }], cari: ["Raket Head"], c: ["Rekomendasikan Head untuk pemain topspin", "Rekomendasikan Head untuk anak"] }),
  t("rm-yonex", "Yonex", { r: "Ezone untuk power-nyaman, Vcore untuk spin.", k: ["Ezone", "Vcore", "Junior"], bab: [{ h: "Lini", isi: ["Ezone: power dan nyaman, sweet spot luas. Versi L lebih ringan.", "Vcore: spin dan kontrol.", "Seri lain: cek spek di label sebelum merekomendasikan."] }], cari: ["Ezone", "Vcore", "Raket Yonex"], c: ["Bedakan Ezone dan Vcore"] }),
  t("rm-babolat", "Babolat", { r: "Pure Drive, Pure Aero, Pure Strike.", k: ["Pure Drive", "Pure Aero", "Pure Strike"], bab: [{ h: "Lini", isi: ["Pure Drive: power, populer, cenderung kaku.", "Pure Aero: spin (seri Nadal/Alcaraz).", "Pure Strike: kontrol untuk pemain agresif."] }], cari: ["Babolat"], c: ["Jelaskan kenapa Pure Drive kurang cocok untuk tennis elbow"] }),
  t("rm-wilson", "Wilson", { r: "Blade untuk kontrol, Ultra untuk power.", k: ["Blade", "Ultra"], bab: [{ h: "Lini", isi: ["Blade: kontrol dan feel, lentur.", "Ultra: power, ramah untuk menengah."] }], cari: ["Wilson"], c: ["Rekomendasikan Wilson untuk pemain menengah"] }),
  t("rm-lain", "Solinco, Dunlop, Prince", { j: "opsional", r: "Merek pelengkap.", k: ["Whiteout", "Blackout", "FX", "SX", "CX", "Beast"], bab: [{ h: "Lini", isi: ["Solinco Whiteout: kontrol. Blackout: power dan spin.", "Dunlop FX: power. SX: spin. CX: kontrol.", "Prince Beast: power, sweet spot luas."] }], cari: ["Solinco", "Raket Dunlop", "Prince"], c: ["Tahu arti FX/SX/CX di Dunlop"] }),
]);

const SENAR = t("senar", "Senar & jasa senar", {
  r: "Senar adalah 'mesin' raket. Jasa senar = pemasukan rutin dan alasan pelanggan kembali ke toko.",
  k: ["Polyester", "Multifilament", "Synthetic gut", "Natural gut", "Hybrid", "Tension"],
  c: ["Jelaskan 4 jenis senar dan untuk siapa", "Sarankan tension dari keluhan pembeli", "Bisa mencatat order jasa senar dengan lengkap"],
}, [
  t("senar-jenis", "Jenis senar", {
    r: "Jenis senar lebih penting dari merek.",
    k: ["Poly", "Multi", "Synthetic gut", "Natural gut", "Hybrid"],
    bab: [
      { h: "Jenis", isi: ["Polyester: kaku, kontrol dan spin, tension cepat turun. Untuk pemain kuat yang sering ganti senar.", "Multifilament: lembut, nyaman, ramah lengan. Untuk rekreasi dan yang punya keluhan siku.", "Synthetic gut: murah, serba bisa, untuk pemula.", "Natural gut: paling nyaman dan mahal.", "Hybrid: dua jenis senar, mis. poly di main + multi di cross."] },
      { h: "Gauge (ketebalan)", isi: ["Angka seperti 1.25 mm: makin tipis makin spin dan feel, tapi lebih cepat putus."] },
    ],
    salah: ["Memasang poly kaku tension tinggi untuk pemula: lengan cepat sakit."],
    cari: ["Senar"],
    c: ["Rekomendasikan senar untuk pemula dan untuk pemain topspin", "Jelaskan arti gauge", "Jelaskan apa itu hybrid"],
  }),
  t("senar-tension", "Tension", {
    r: "Tension rendah = power dan nyaman, tinggi = kontrol.",
    k: ["lbs/kg", "Rentang raket", "Tension loss"],
    bab: [{ h: "Panduan", isi: ["Ikuti rentang tension yang tertulis di raket (mis. 50–60 lbs).", "Mulai dari tengah rentang kalau pembeli belum tahu.", "Keluhan lengan → turunkan 2–4 lbs, pakai senar lembut.", "Senar poly turun tension cepat: sarankan ganti rutin walau belum putus."] }],
    c: ["Jelaskan kenapa senar poly perlu diganti walau belum putus", "Sarankan tension untuk pembeli baru"],
  }),
  t("senar-jasa", "Alur jasa senar", {
    r: "Catat lengkap supaya tidak salah pasang.",
    k: ["Nota jasa", "Counter mesin", "Nama & WA"],
    bab: [{ h: "Langkah", isi: ["Catat: raket, senar, tension, nama dan WA pelanggan, waktu ambil.", "Buat nota di POS dengan item jasa senar (+ senar kalau beli di toko).", "Pasang di mesin; counter mesin per cabang tercatat di Hub.", "Kabari pelanggan lewat WA saat selesai."] }],
    salah: ["Tidak mencatat tension: pelanggan komplain hasil tidak sesuai."],
    c: ["Bisa membuat nota jasa senar di POS", "Mencatat order senar lengkap 5 data"],
  }),
]);

const SENAR_MEREK = t("senar-merek", "Senar yang ada di toko", {
  j: "saran",
  r: "Kelompokkan dulu jenisnya, baru merek.",
  k: ["Luxilon", "Yonex Poly Tour", "Solinco", "Babolat RPM", "Volkl Cyclone", "Yonex Rexis"],
  c: ["Sebutkan 3 poly populer dan 1 senar nyaman dari stok toko"],
}, [
  t("snm-poly", "Polyester populer", { r: "Pilihan poly dari patokan sampai terjangkau.", k: ["ALU Power", "4G", "Poly Tour", "Hyper-G", "Tour Bite", "RPM Blast", "Cyclone"], bab: [{ h: "Pilihan", isi: ["Luxilon ALU Power: patokan poly kontrol, tension cepat turun. Luxilon 4G: lebih tahan tension.", "Yonex Poly Tour (Pro, Strike, Rev): serba bisa, Pro lebih lembut.", "Solinco Hyper-G: spin dan kontrol. Tour Bite: bersegi, spin tajam. Confidential: tahan tension. Mach-10: lebih lembut.", "Babolat RPM Blast dan Volkl Cyclone: bersegi untuk spin.", "Toroline, Signum Pro, Tecnifibre Razor, Grapplesnake, MSV, Head Hawk, Toalson, Deshibeli: pilihan lain dengan harga beragam."] }], cari: ["Luxilon", "Polytour", "Solinco", "RPM", "Cyclone"], c: ["Bandingkan ALU Power dan Hyper-G"] }),
  t("snm-nyaman", "Senar nyaman", { r: "Untuk pemula dan pemain dengan keluhan lengan.", k: ["Rexis", "Synthetic gut", "Hybrid"], bab: [{ h: "Pilihan", isi: ["Yonex Rexis: multifilament nyaman.", "Babolat / Volkl synthetic gut: murah dan serba bisa.", "Keluhan lengan: multifilament atau hybrid, tension lebih rendah."] }], cari: ["Rexis", "Synthetic"], c: ["Rekomendasikan senar untuk tennis elbow"] }),
]);

const BOLA = t("bola", "Bola & aksesoris", {
  r: "Barang kecil yang paling sering jadi upsell dan alasan pelanggan rutin datang.",
  k: ["Stage 1/2/3", "Extra Duty", "Isi 4", "Isi 12", "Overgrip", "Dampener"],
  c: ["Jelaskan bola stage untuk anak", "Selalu menawarkan 1 aksesoris di setiap penjualan sepatu/raket"],
}, [
  t("bola-jenis", "Bola", {
    r: "Bola dewasa vs bola transisi anak.",
    k: ["Stage 3 (merah)", "Stage 2 (oranye)", "Stage 1 (hijau)", "Extra Duty", "Regular Duty"],
    bab: [
      { h: "Bola anak (stage)", isi: ["Stage 3 (merah): paling lambat dan lembut, untuk anak kecil/lapangan mini.", "Stage 2 (oranye): menengah.", "Stage 1 (hijau): hampir seperti bola dewasa, untuk transisi."] },
      { h: "Bola dewasa", isi: ["Extra Duty: hard court. Regular Duty: clay/indoor.", "Dunlop ATP: bola resmi turnamen ATP.", "Nassau: Championship, Extra Duty, Smash, dan Stage.", "Isi 4 per tabung, isi 12 per pak."] },
    ],
    salah: ["Menjual bola dewasa untuk anak pemula: terlalu cepat, anak sulit belajar."],
    cari: ["Bola"],
    c: ["Rekomendasikan bola untuk anak 7 tahun", "Jelaskan beda Extra Duty dan Regular Duty"],
  }),
  t("aksesoris", "Aksesoris", {
    r: "Pelengkap yang menaikkan nilai nota.",
    k: ["Overgrip", "Dampener", "Kaos kaki", "Wristband", "Tas raket"],
    bab: [{ h: "Pasangan upsell", isi: ["Raket → senar + overgrip.", "Sepatu → kaos kaki tenis.", "Pemain rutin → bola isi 12 dan tas raket.", "Pemain yang mengeluh getaran → dampener."] }],
    cari: ["Grip", "Wristband", "Damper", "Tas"],
    c: ["Sebutkan pasangan upsell untuk sepatu dan raket"],
  }),
]);

const CARA_JUAL = t("cara-jual", "Cara menjual", {
  r: "Pengetahuan produk baru berguna kalau dipakai dengan cara yang benar: gali kebutuhan, rekomendasi 1+1, upsell, jawab keberatan.",
  k: ["Gali kebutuhan", "Rekomendasi 1+1", "Upsell", "Keberatan", "Follow up WA"],
  c: ["Melayani 1 pembeli dengan alur gali → rekomendasi → upsell", "Menjawab keberatan 'kemahalan' tanpa langsung kasih diskon"],
}, [
  t("gali", "Gali kebutuhan", { r: "Dengarkan dulu, jangan langsung tunjuk barang termahal.", k: ["Level", "Lapangan", "Frekuensi", "Keluhan", "Budget"], bab: [{ h: "Langkah", isi: ["Sapa dan tanya: 'Lagi cari apa, kak? Buat main sendiri atau hadiah?'", "Tanya level, lapangan, frekuensi, keluhan alat sekarang, budget.", "Ulangi kebutuhan pembeli dengan kalimatmu sendiri sebelum merekomendasikan."] }], salah: ["Langsung menyebut harga termahal.", "Bertanya terlalu banyak sekaligus seperti interogasi."], c: ["Bisa menggali kebutuhan dalam 5 pertanyaan"] }),
  t("rekomendasi", "Rekomendasi 1 + 1", { r: "1 pilihan utama + 1 alternatif.", k: ["Pilihan utama", "Alternatif", "Bahasa pembeli"], bab: [{ h: "Cara", isi: ["Tunjukkan 1 pilihan paling cocok dan jelaskan alasannya.", "Beri 1 alternatif lebih murah atau lebih tinggi.", "Pakai bahasa pembeli: 'lebih awet', 'lebih ringan', bukan sekadar angka spek."] }], c: ["Bisa menjelaskan alasan rekomendasi tanpa istilah teknis"] }),
  t("upsell", "Upsell", { r: "Tawarkan yang memang dibutuhkan.", k: ["Kaos kaki", "Senar", "Overgrip", "Bola isi 12"], bab: [{ h: "Cara", isi: ["POS memberi saran barang pelengkap di keranjang: pakai.", "Satu tawaran per transaksi cukup, jangan memaksa.", "Jelaskan manfaat, bukan harga."] }], c: ["Pakai saran barang di POS minimal 1x per hari"] }),
  t("keberatan", "Menjawab keberatan", { j: "saran", r: "Keberatan = pembeli masih tertarik.", k: ["Kemahalan", "Pikir dulu", "Bandingkan online"], bab: [{ h: "Jawaban", isi: ["'Kemahalan' → bandingkan umur pakai, garansi, kenyamanan. Tawarkan alternatif 1+1 yang lebih murah.", "'Mau pikir dulu' → simpan WA (wajib di nota), kirim info lanjutan.", "'Di online lebih murah' → harga resmi sama, di toko bisa coba langsung dan ada layanan senar."] }], salah: ["Langsung memberi diskon tanpa ditanya."], c: ["Bisa menjawab 3 keberatan umum"] }),
]);

const SKRIP = t("skrip", "Contoh percakapan", {
  j: "saran",
  r: "Pola percakapan untuk ditiru, bukan dihafal.",
  k: ["Sepatu", "Raket", "Jasa senar"],
  c: ["Praktik roleplay jual sepatu dengan Head Branch"],
}, [
  t("skrip-sepatu", "Pembeli cari sepatu", { r: "Alur jual sepatu dari sapaan sampai upsell.", dialog: [["Sales", "Biasa main di lapangan apa, kak? Seminggu berapa kali?"], ["Pembeli", "Hard court, 3 kali."], ["Sales", "Ukuran sepatu sehari-hari berapa, merek apa? Kakinya termasuk lebar?"], ["Pembeli", "42, agak lebar."], ["Sales", "Untuk 3x seminggu di hard court saya sarankan Gel-Resolution, solnya awet dan stabil. Kalau mau lebih ringan ada Solution Speed. Coba dua-duanya ya."], ["Sales", "Mau sekalian kaos kaki tenisnya? Lebih empuk dan tidak lecet."]], c: ["Roleplay skrip ini sekali"] }),
  t("skrip-raket", "Pembeli cari raket", { r: "Alur jual raket.", dialog: [["Sales", "Sudah berapa lama main, kak? Raketnya sekarang apa?"], ["Pembeli", "Baru setahun, kadang siku agak sakit."], ["Sales", "Kalau begitu cari yang lebih lentur dan nyaman. Yang ini head 100, lebih ramah lengan. Senarnya saya sarankan yang lembut, tension jangan terlalu tinggi."], ["Sales", "Mau sekalian dipasang senar dan overgrip? Bisa ditunggu."]], c: ["Roleplay skrip ini sekali"] }),
]);

// ================= SOP =================
const SOP_POS = t("sop-pos", "SOP kasir (POS)", {
  r: "Semua transaksi toko lewat Tirtonic POS. Salah pilih sales = bonus salah orang; salah metode bayar = selisih kas.",
  k: ["Pilih sales", "Scan/RFID", "No. WA wajib", "Diskon F2", "Bayar F4", "Tahan F8", "Tutup kasir"],
  c: ["Membuat 1 transaksi lengkap tanpa bantuan", "Tahu batas diskon tanpa persetujuan (5%)", "Menutup kasir dengan kas buta"],
}, [
  t("pos-transaksi", "Transaksi", {
    r: "Urutan transaksi yang benar.",
    k: ["Sales", "Scan", "No. WA", "Diskon", "Metode bayar"],
    bab: [{ h: "Langkah", isi: ["Pilih sales (bonus masuk ke sales yang dipilih).", "Scan barcode / RFID / cari nama. Cek label stok cabang di bawah nama barang.", "Isi no. WA pelanggan (wajib).", "Diskon (F2): sampai 5% bebas; di atas itu wajib persetujuan Owner lewat WA.", "Bayar (F4): Tunai, Debit/Kredit EDC (pilih bank), Transfer, QRIS, atau Split.", "Nota tercetak dan terkirim ke WA pelanggan."] }],
    salah: ["Salah pilih sales.", "Memilih EDC bank yang salah: rekap tutup kasir selisih.", "Menjual barang yang stoknya di cabang lain tanpa minta pindah barang."],
    c: ["Transaksi split tunai + QRIS", "Transaksi dengan diskon 5%", "Tahu cara minta persetujuan diskon di atas 5%"],
  }),
  t("pos-tahan", "Tahan & nota online", { r: "Melayani beberapa pembeli dan mencetak pesanan online.", k: ["Tahan F8", "Nota online"], bab: [{ h: "Langkah", isi: ["Tahan (F8) menyimpan keranjang sementara melayani pembeli lain.", "Nota online = pesanan marketplace/web yang ditugaskan ke cabang ini.", "Buka Nota online → cetak → ambil barang → packing."] }], c: ["Mencetak 1 nota online"] }),
  t("pos-tutup", "Tutup kasir", { r: "Akhir shift.", k: ["Kas buta", "Rekap EDC/QRIS"], bab: [{ h: "Langkah", isi: ["Tekan Tutup kasir.", "Hitung uang laci, isi angka (angka sistem tidak ditampilkan).", "Rekap EDC/QRIS/transfer terkirim otomatis."] }], c: ["Tutup kasir tanpa selisih"] }),
  t("pos-minta", "Minta barang cabang lain", { j: "saran", r: "Barang kosong di cabang tapi ada di cabang lain.", k: ["Minta barang ke gudang"], bab: [{ h: "Langkah", isi: ["Menu POS → Minta barang ke gudang → pilih barang, qty, alasan.", "WMS memproses pindah barang dan mengirim dus ber-QR."] }], c: ["Membuat 1 permintaan barang"] }),
]);

const SOP_ONLINE = t("sop-online", "SOP pesanan online", {
  r: "Pesanan marketplace (Shopee, Tokopedia/TikTok, Blibli) dan tirtonic.com masuk ke Hub dan grup WA. Cabang penyiap ditentukan dengan membalas notifikasi.",
  k: ["Grup WA", "Balas nama cabang", "Nota online", "Inbox", "Pre-order", "Status WA"],
  c: ["Menentukan cabang penyiap dengan membalas grup", "Memisah pesanan ke 2 cabang lewat balasan foto", "Membalas chat Inbox dalam jam kerja"],
}, [
  t("online-cabang", "Tentukan cabang penyiap", {
    r: "Tanpa balasan, nota tidak muncul di POS mana pun.",
    k: ["Balas pesan utama", "Balas foto produk"],
    bab: [{ h: "Langkah", isi: ["Setiap pesanan → notifikasi grup WA + foto tiap produk.", "Balas pesan utama dengan nama cabang (Jogja/Solo/Semarang) → seluruh pesanan ke cabang itu.", "Balas foto produk → hanya produk itu ke cabang itu (pesanan dipisah).", "Pastikan semua produk di pesanan sudah punya cabang."] }],
    salah: ["Hanya membalas satu foto produk: produk lain di pesanan yang sama tidak muncul di POS."],
    c: ["Pisahkan 1 pesanan 2 produk ke 2 cabang"],
  }),
  t("online-inbox", "Inbox & chat", { r: "WA, IG, dan chat marketplace di satu tempat.", k: ["Inbox", "Bot malam", "Link pesanan"], bab: [{ h: "Langkah", isi: ["Bot malam membalas 21.00–09.00; pagi cek ulang chat yang dibalas bot.", "Pesanan dari chat: buat link tirtonic.com/o/{kode}, pembeli transfer dengan kode unik."] }], c: ["Membuat 1 link pesanan dari Inbox"] }),
  t("online-po", "Pre-order", { j: "saran", r: "Pantau PO sampai barang tiba.", k: ["Halaman Pre-Order", "Estimasi"], bab: [{ h: "Langkah", isi: ["Halaman Pre-Order: semua transaksi PO + produk PO.", "Sampaikan estimasi tiba ke pembeli."] }], c: ["Tahu status semua PO aktif"] }),
  t("online-status", "Status WA", { j: "saran", r: "Target konten harian.", k: ["10 konten/hari"], bab: [{ h: "Target", isi: ["10 konten per OS per hari dari menu Status WA."] }], c: ["Memenuhi target Status WA seminggu"] }),
]);

const SOP_STOK = t("sop-stok", "SOP stok & gudang", {
  r: "Stok yang benar = tidak ada jual barang kosong. Semua perubahan stok lewat Hub supaya Accurate, POS, marketplace, dan web ikut benar.",
  k: ["Produk Accurate", "Tambah produk", "Edit stok", "Pindah barang", "RFID", "Opname"],
  c: ["Menambah produk baru lengkap dengan varian", "Mengoreksi stok lewat Edit stok", "Memproses 1 pindah barang sampai diterima"],
}, [
  t("stok-produk", "Produk baru", { r: "Dari Hub ke Accurate.", k: ["Varian", "Barcode", "Stok awal", "Modal"], bab: [{ h: "Langkah", isi: ["Produk Accurate → Tambah produk: varian, harga, barcode, stok awal per cabang.", "Harga modal boleh kosong: stok ditahan sampai Finance mengisi di Modal Produk.", "Lalu Pasangkan Tag RFID (sementara semua tag masuk Jogja)."] }], salah: ["Menambah barang langsung di Accurate tanpa Hub."], c: ["Menambah 1 produk 3 ukuran"] }),
  t("stok-edit", "Edit stok", { r: "Koreksi stok per gudang.", k: ["Penyesuaian Persediaan"], bab: [{ h: "Langkah", isi: ["Produk Accurate → Edit stok → isi angka per gudang.", "Otomatis jadi Penyesuaian Persediaan di Accurate."] }], salah: ["Input penyesuaian manual lagi di Accurate (dobel)."], c: ["Mengoreksi 1 stok"] }),
  t("stok-pindah", "Pindah barang", { r: "Antar cabang dengan dus ber-QR.", k: ["QR dus", "Mengetahui", "Transit"], bab: [{ h: "Langkah", isi: ["Permintaan dari POS → WMS → kirim per dus dengan label QR.", "Penerima scan QR + foto dus → terima.", "Kepala cabang asal dan tujuan tap Mengetahui."] }], salah: ["Mencatat Pemindahan Barang manual di Accurate."], c: ["Mengirim 1 dus pindah barang"] }),
  t("stok-opname", "Opname & Cek SKU", { j: "saran", r: "Mencocokkan fisik dengan sistem.", k: ["Opname", "Cek SKU", "Scan barcode"], bab: [{ h: "Langkah", isi: ["Stock opname dari menu WMS.", "Cek SKU: konfirmasi barang yang SKU-nya ragu dengan scan barcode."] }], c: ["Ikut 1 sesi opname"] }),
]);

const SOP_FINANCE = t("sop-finance", "SOP Finance", {
  r: "Uang masuk/keluar, harga modal, refund, dan payroll.",
  k: ["Modal Produk", "Daily Sales", "Cek Transfer", "Refund", "Payroll"],
  c: ["Mengisi modal produk yang tertahan", "Mencocokkan Daily Sales dengan Tutup Kasir"],
}, [
  t("fin-modal", "Modal Produk", { r: "Stok tertahan sampai modal diisi.", k: ["Stok tertahan"], bab: [{ h: "Langkah", isi: ["Buka Modal Produk, isi harga modal tiap barang.", "Setelah diisi, stok yang tertahan masuk ke Accurate."] }], c: ["Mengosongkan antrean Modal Produk"] }),
  t("fin-kas", "Daily & monthly sales", { r: "Kontrol harian.", k: ["Tutup Kasir", "Cek Transfer"], bab: [{ h: "Langkah", isi: ["Cek Daily Sales dan Tutup Kasir tiap cabang.", "Cek Transfer untuk pembayaran transfer/kode unik."] }], c: ["Menemukan 1 selisih dan penyebabnya"] }),
  t("fin-refund", "Refund & retur", { j: "saran", r: "Bersama OS.", k: ["Refund Website", "Retur Shopee"], bab: [{ h: "Langkah", isi: ["Refund Website diproses bersama OS.", "Retur Shopee: cek dana dan barang kembali."] }], c: ["Memproses 1 refund"] }),
  t("fin-payroll", "Payroll", { j: "saran", r: "Gaji bulanan.", k: ["Kasbon", "Telat", "Payslip"], bab: [{ h: "Isi", isi: ["Gaji bulanan, kasbon via ACC, telat proporsional, payslip."] }], c: ["Menjalankan payroll 1 bulan"] }),
]);

const SOP_STUDIO = t("sop-studio", "SOP Studio", {
  r: "Konten yang menjual produk yang benar-benar ada di toko, dengan harga dan stok yang benar.",
  k: ["Produk Master", "Produk web", "Status WA", "Instagram", "Banner POS", "Iklan"],
  c: ["Mengecek harga dan stok sebelum posting", "Membuat produk web baru lengkap"],
}, [
  t("studio-produk", "Produk Master & web", { r: "Produk web baru langsung tayang di tirtonic.com.", k: ["Foto", "Varian", "Harga"], bab: [{ h: "Langkah", isi: ["Foto dan deskripsi di Produk Master.", "Cek harga sebelum tayang."] }], salah: ["Produk web tanpa harga: bisa terbeli gratis (pembeli hanya bayar ongkir)."], c: ["Mengecek 10 produk web tidak ada yang harga 0"] }),
  t("studio-konten", "Konten & iklan", { r: "Saluran konten.", k: ["Status WA", "Instagram", "Banner", "Iklan"], bab: [{ h: "Saluran", isi: ["Status WA, Instagram, Banner Layar POS, Iklan."] }], c: ["Membuat 1 banner POS"] }),
]);

const SOP_HR = t("sop-hr", "SOP HR", {
  r: "Orang, jadwal, dan aturan.",
  k: ["Jadwal Kerja", "Pengajuan", "Rekrutmen", "Onboarding"],
  c: ["Menyusun jadwal 1 bulan", "Memproses pengajuan dalam 1 hari kerja"],
}, [
  t("hr-jadwal", "Jadwal & pengajuan", { r: "Jadwal bulanan dan pengajuan.", k: ["Jadwal", "Cuti", "Lembur", "Reimburse", "Kasbon"], bab: [{ h: "Langkah", isi: ["Jadwal Kerja bulanan.", "Pengajuan Masuk: cuti, lembur, reimburse, kasbon."] }], c: ["Menyetujui 1 pengajuan"] }),
  t("hr-rekrut", "Rekrutmen & onboarding", { r: "Karyawan baru menyelesaikan roadmap SDM++ di minggu pertama.", k: ["Rekrutmen", "SDM++"], bab: [{ h: "Langkah", isi: ["Pastikan karyawan baru membuka SDM++ di hari pertama."] }], c: ["Onboarding 1 karyawan dengan SDM++"] }),
]);

const LEAD = t("lead", "Memimpin toko", {
  r: "Head Branch bertanggung jawab atas stok, kasir, dan kemampuan tim di cabangnya.",
  k: ["Kontrol harian", "Mengetahui", "Buddy", "Progres SDM++"],
  c: ["Mengecek tutup kasir dan nota online setiap hari", "Memasangkan buddy untuk sales yang tertinggal"],
}, [
  t("lead-kontrol", "Kontrol harian", { r: "Rutinitas harian kepala cabang.", k: ["Tutup Kasir", "Nota online", "Mengetahui"], bab: [{ h: "Checklist harian", isi: ["Cek Tutup Kasir dan selisih kas.", "Pastikan nota online cabang tercetak dan terkirim hari itu.", "Tap Mengetahui untuk setiap pindah barang."] }], c: ["Seminggu tanpa nota online tertinggal"] }),
  t("lead-tim", "Membimbing tim", { r: "Naikkan kemampuan tim secara merata.", k: ["Buddy", "Roleplay", "SDM++"], bab: [{ h: "Cara", isi: ["Pantau progres SDM++ tiap sales.", "Jadikan sales terkuat di tiap kategori sebagai buddy.", "Roleplay skrip penjualan seminggu sekali."] }], c: ["Mengadakan 1 sesi roleplay"] }),
]);

export const ROADMAP: Record<SdmRole, { judul: string; ringkas: string; bagian: Topik[] }> = {
  semua: { judul: "Semua karyawan", ringkas: "Dasar wajib untuk siapa pun di Tirtonic.", bagian: [DASAR, TENIS101] },
  sales: { judul: "Sales toko", ringkas: "Dari dasar tenis sampai menjual dengan percaya diri.", bagian: [DASAR, TENIS101, SEPATU, SEPATU_MEREK, RAKET, RAKET_MEREK, SENAR, SENAR_MEREK, BOLA, CARA_JUAL, SKRIP, SOP_POS] },
  os: { judul: "Order Specialist", ringkas: "Menjawab chat dengan tepat dan memproses pesanan online tanpa salah.", bagian: [DASAR, TENIS101, SEPATU, SEPATU_MEREK, RAKET, RAKET_MEREK, SENAR, SENAR_MEREK, BOLA, SOP_ONLINE, SOP_POS] },
  lead: { judul: "Head Branch", ringkas: "Semua materi sales + kontrol toko dan tim.", bagian: [DASAR, TENIS101, SEPATU, SEPATU_MEREK, RAKET, RAKET_MEREK, SENAR, SENAR_MEREK, BOLA, CARA_JUAL, SKRIP, SOP_POS, SOP_STOK, LEAD] },
  wms: { judul: "WMS & Stock Room", ringkas: "Stok benar di semua cabang dan semua channel.", bagian: [DASAR, TENIS101, SOP_STOK, SOP_ONLINE] },
  finance: { judul: "Finance", ringkas: "Modal, kas, refund, dan payroll.", bagian: [DASAR, TENIS101, SOP_FINANCE] },
  studio: { judul: "Tirtonic Studio", ringkas: "Konten yang akurat untuk produk yang ada.", bagian: [DASAR, TENIS101, SEPATU, SEPATU_MEREK, RAKET, RAKET_MEREK, SOP_STUDIO] },
  hr: { judul: "HR", ringkas: "Jadwal, pengajuan, dan onboarding.", bagian: [DASAR, TENIS101, SOP_HR] },
};

export const MATERI_PRODUK: Topik[] = [TENIS101, SEPATU, SEPATU_MEREK, RAKET, RAKET_MEREK, SENAR, SENAR_MEREK, BOLA, CARA_JUAL, SKRIP];
export const MATERI_SOP: Topik[] = [DASAR, SOP_POS, SOP_ONLINE, SOP_STOK, SOP_FINANCE, SOP_STUDIO, SOP_HR, LEAD];

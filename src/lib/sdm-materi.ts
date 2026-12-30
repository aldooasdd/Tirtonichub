// SDM++ materi: tiap topik = ringkasan, kata kunci, rincian, dan checklist "lanjut kalau kamu bisa" (gaya roadmap.sh).
// ponytail: statis di kode (draft v2, perlu dicek Store Lead). Materi merek hanya untuk seri yang ada stoknya di toko (cek 31 Des 2026).
import type { SdmRole } from "./sdm";

/** inti = wajib (kotak gelap), saran = disarankan (kuning), opsional = boleh dilewati (abu). */
export type Jenis = "inti" | "saran" | "opsional";
export type Topik = { id: string; judul: string; j: Jenis; r: string; k?: string[]; isi?: string[]; c?: string[]; sub?: Topik[] };
type Opsi = Omit<Topik, "id" | "judul" | "sub" | "j"> & { j?: Jenis };
const t = (id: string, judul: string, o: Opsi, sub?: Topik[]): Topik => ({ id, judul, j: o.j ?? "inti", ...o, sub });

// ================= Dasar =================
const DASAR = t("dasar", "Dasar Tirtonic", {
  r: "Tirtonic adalah toko tenis dengan 3 cabang (Jogja, Solo, Semarang), toko online di marketplace, dan tirtonic.com. Semua pekerjaan dicatat di Tirtonic Hub.",
  k: ["Tirtonic Hub", "Tirtonic POS", "tirtonic.com", "Accurate", "3 cabang"],
  c: ["Sebutkan 3 cabang Tirtonic dan cabang tempat kamu bekerja", "Jelaskan beda Tirtonic Hub, Tirtonic POS, dan tirtonic.com", "Tahu ke mana melapor kalau sistem bermasalah"],
}, [
  t("dasar-hub", "Tirtonic Hub", {
    r: "Aplikasi internal untuk semua karyawan. Menu yang muncul mengikuti role yang sedang aktif.",
    k: ["Beranda", "Pengajuan", "Notifikasi", "Lapor", "Ganti role"],
    isi: ["Login dengan akun Hub masing-masing, jangan pinjam akun orang lain.", "Kalau punya lebih dari satu role, ganti role dari menu akun untuk melihat menu role lain.", "Notifikasi penting juga dikirim lewat WA Tirtonichub."],
    c: ["Bisa login dan ganti role", "Bisa menemukan menu Pengajuan dan Lapor"],
  }),
  t("dasar-sistem", "Sistem yang dipakai", {
    r: "Hub = data & pekerjaan, POS = kasir toko, tirtonic.com = toko online sendiri, Accurate = pembukuan & stok resmi.",
    k: ["POS", "Marketplace", "Accurate", "Stok Hub"],
    isi: ["Stok yang tampil di kasir = stok Hub per cabang; barang & harga dari Produk Accurate.", "Pesanan Shopee, Tokopedia/TikTok, Blibli, dan tirtonic.com masuk otomatis ke Hub."],
    c: ["Jelaskan dari mana stok di kasir diambil", "Sebutkan marketplace tempat Tirtonic berjualan"],
  }),
  t("dasar-lapor", "Lapor & etika data", {
    j: "saran",
    r: "Ada yang salah di sistem atau operasional, laporkan lewat menu Lapor dengan foto/screenshot.",
    k: ["Lapor", "Screenshot", "Data pelanggan"],
    isi: ["Jangan sebar data pelanggan (nomor WA, alamat) di luar keperluan pesanan.", "Jangan kirim password atau kode OTP ke siapa pun."],
    c: ["Pernah membuat laporan lewat menu Lapor", "Tahu data apa yang tidak boleh dibagikan"],
  }),
]);

const TENIS101 = t("tenis101", "Tenis 101", {
  r: "Dasar permainan tenis supaya bisa ngobrol nyambung dengan pembeli: jenis lapangan, level pemain, dan istilah.",
  k: ["Hard court", "Clay", "Pemula", "Menengah", "Lanjut", "Topspin", "Slice"],
  c: ["Jelaskan 3 jenis lapangan dan pengaruhnya ke sepatu", "Bisa menebak level pemain dari 3 pertanyaan", "Jelaskan arti topspin dan slice"],
}, [
  t("lapangan", "Jenis lapangan", {
    r: "Jenis lapangan menentukan sol sepatu, jenis bola, dan seberapa cepat barang aus.",
    k: ["Hard court", "Clay", "Rumput sintetis", "Omni/all-court"],
    isi: ["Hard court (semen/akrilik): paling umum di Indonesia. Sol cepat aus, perlu sol awet dan bantalan.", "Clay (tanah liat): licin, butuh sol pola zig-zag/herringbone penuh supaya grip dan tanah tidak menempel.", "Rumput sintetis/karpet: sol rata atau ber-bintil kecil.", "All-court: satu sepatu untuk banyak lapangan, pilihan aman untuk pemula."],
    c: ["Sebutkan lapangan yang paling umum di kota cabangmu", "Jelaskan kenapa pemain hard court perlu sol awet"],
  }),
  t("level", "Level pemain", {
    r: "Rekomendasi selalu mulai dari level pemain, bukan dari harga.",
    k: ["Pemula", "Rekreasi", "Menengah", "Lanjut/turnamen", "Junior"],
    isi: ["Pemula: baru mulai atau main sesekali. Butuh nyaman dan memaafkan kesalahan.", "Menengah: rutin main, sudah bisa reli, mulai cari kontrol dan spin.", "Lanjut: ikut turnamen/latihan rutin, punya preferensi spek, sering ganti senar.", "Junior: anak-anak, alat menyesuaikan tinggi badan dan bola transisi (stage)."],
    c: ["Tanyakan 3 hal untuk menebak level pemain", "Beri contoh kebutuhan alat pemula vs lanjut"],
  }),
  t("istilah", "Istilah dasar", {
    j: "saran",
    r: "Istilah yang sering dipakai pembeli.",
    k: ["Forehand", "Backhand", "Serve", "Volley", "Baseline", "Topspin", "Slice", "Sweet spot"],
    isi: ["Topspin: bola berputar ke depan, melambung lalu jatuh cepat.", "Slice: putaran ke belakang, bola rendah dan melayang.", "Baseline player: main dari garis belakang. Serve-and-volley: maju ke net.", "Sweet spot: titik di senar yang menghasilkan pukulan paling enak."],
    c: ["Jelaskan istilah sweet spot ke pembeli awam"],
  }),
]);

// ================= Produk =================
const SEPATU = t("sepatu", "Sepatu tenis", {
  r: "Produk paling mahal dan paling sering ditanya. Salah rekomendasi ukuran atau tipe = retur dan pembeli kecewa.",
  k: ["Lapangan", "Ukuran", "Lebar kaki", "Speed", "Stability", "Cushion", "Garansi sol"],
  c: ["Rekomendasikan sepatu dari 4 pertanyaan (lapangan, frekuensi, ukuran, lebar kaki)", "Jelaskan beda sepatu speed dan stability", "Tahu merek mana yang ukurannya cenderung kecil"],
}, [
  t("sepatu-court", "Pilih sesuai lapangan", {
    r: "Pertanyaan pertama selalu: main di lapangan apa dan seminggu berapa kali.",
    k: ["Hard court", "Clay", "All-court", "Frekuensi"],
    isi: ["Hard court rutin (3x+/minggu): sol tebal dan awet, pilih seri stability.", "Clay: pilih versi Clay dari model yang sama (nama ada kata 'Clay').", "Main jarang: entry level sudah cukup, lebih hemat."],
    c: ["Bisa memilih antara versi biasa dan versi Clay"],
  }),
  t("sepatu-fit", "Ukuran & fit", {
    r: "Ukuran tiap merek berbeda. Tenis banyak gerak ke samping, jadi tumit harus terkunci.",
    k: ["Ukuran EU/US", "Wide", "Toe box", "Tumit terkunci"],
    isi: ["Tanya ukuran sepatu sehari-hari dan mereknya.", "Ujung jari: sisakan ±0,5–1 cm.", "Kaki lebar: cari varian Wide, Yonex Power Cushion, Mizuno, atau New Balance lebar 2E.", "Asics dan Nike cenderung pas/kecil, ragu → coba naik setengah nomor.", "Ragu di antara 2 ukuran: minta pembeli mencoba keduanya."],
    c: ["Bisa mengukur sisa ruang di ujung jari", "Sebutkan 2 pilihan untuk kaki lebar"],
  }),
  t("sepatu-tipe", "Tipe sepatu", {
    r: "Hampir semua sepatu tenis masuk salah satu dari 3 tipe ini.",
    k: ["Speed", "Stability", "Cushion/Comfort"],
    isi: ["Speed: ringan, untuk pemain lincah. Lebih cepat aus.", "Stability: untuk baseline dan yang sering sliding. Lebih berat tapi awet.", "Cushion/Comfort: empuk, untuk pemula, rekreasi, dan pemain berbadan besar."],
    c: ["Beri contoh 1 model untuk tiap tipe dari stok toko"],
  }),
  t("sepatu-rawat", "Perawatan & garansi", {
    j: "opsional",
    r: "Saran perawatan membuat pembeli puas lebih lama.",
    k: ["Jangan dijemur langsung", "Garansi sol", "Pakai khusus lapangan"],
    isi: ["Pakai sepatu tenis hanya untuk main tenis supaya sol awet.", "Keringkan dengan diangin-anginkan, jangan dijemur di bawah matahari langsung.", "Beberapa seri punya garansi sol 6 bulan dari pabrik; cek kartu di dus."],
    c: ["Bisa memberi 2 tips perawatan sepatu"],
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
    isi: ["Gel-Resolution (X): andalan baseline. Sangat stabil, sol awet, ada versi Clay. Aman untuk main 3x+/minggu.", "Solution Speed / Solution Swift FF: ringan dan cepat untuk pemain lincah.", "Court FF: seri Novak, fit ketat dan responsif, untuk menengah-lanjut.", "Gel-Dedicate: entry level nyaman dan terjangkau, ada versi Wide.", "Gel-Challenger: entry-menengah, stabil, nilai terbaik untuk rekreasi rutin.", "Court Slide / Gel-Game: entry dan junior.", "Ukuran cenderung pas/kecil."],
    c: ["Bandingkan Gel-Resolution dan Solution Speed dalam 2 kalimat"],
  }),
  t("sm-nike", "Nike", {
    r: "Vapor untuk kecepatan, GP Challenge untuk stabilitas.",
    k: ["Vapor 12", "Vapor Pro 3", "GP Challenge", "HC", "M/W"],
    isi: ["Vapor 12 / Vapor Pro 3: ringan, cepat, profil rendah. Fit sempit, kurang cocok kaki lebar. Vapor 12 versi atas, Vapor Pro versi harga menengah.", "GP Challenge (1.5 / Pro): lebih stabil dan empuk dari Vapor, untuk baseline.", "Kode HC = hard court. M = pria, W = wanita."],
    c: ["Jelaskan arti kode HC, M, dan W di nama sepatu Nike"],
  }),
  t("sm-adidas", "Adidas", {
    r: "Barricade untuk awet, Ubersonic untuk ringan, GameCourt untuk pemula.",
    k: ["Barricade", "Ubersonic", "Avaflash", "Defiant Speed", "GameCourt", "CourtJam"],
    isi: ["Barricade: paling stabil dan awet.", "Ubersonic: sangat ringan, upper seperti kaus kaki.", "Avaflash: ringan dan nyaman, harga menengah.", "Defiant Speed: ringan dan responsif.", "GameCourt / CourtJam: entry level."],
    c: ["Rekomendasikan 1 Adidas untuk pemula dan 1 untuk pemain berat"],
  }),
  t("sm-mizuno", "Mizuno", {
    r: "Last Jepang yang cenderung lega di depan, cocok kaki Asia.",
    k: ["Wave Exceed", "Wave Enforce", "Break Shot"],
    isi: ["Wave Exceed: ringan dan cepat.", "Wave Enforce: stabil untuk baseline.", "Break Shot: entry level yang awet."],
    c: ["Tahu kapan menyarankan Mizuno"],
  }),
  t("sm-yonex", "Yonex", {
    r: "Bantalan Power Cushion dan toe box lebar.",
    k: ["Power Cushion", "AD Accel"],
    isi: ["Power Cushion: empuk dan lebar, cocok kaki lebar.", "AD Accel: ringan dan cepat dengan Power Cushion+."],
    c: ["Jelaskan kelebihan Yonex untuk kaki lebar"],
  }),
  t("sm-lain", "Lacoste, K-Swiss, New Balance, Head", {
    j: "opsional",
    r: "Merek pelengkap dengan karakter masing-masing.",
    k: ["Lacoste AG-LT", "K-Swiss Ultrashot", "New Balance 2E", "Head Sprint", "Head Revolt"],
    isi: ["Lacoste AG-LT: ringan dan kontrol.", "K-Swiss Ultrashot / Hypercourt: stabil, awet, bantalan nyaman.", "New Balance: beberapa model ada lebar 2E/4E.", "Head Sprint (ringan) dan Revolt (stabil)."],
    c: ["Sebutkan merek yang punya pilihan lebar 2E"],
  }),
]);

const RAKET = t("raket", "Raket", {
  r: "Spek raket menentukan cocok atau tidaknya untuk pemain. Pelajari cara membaca label di leher raket.",
  k: ["Berat", "Head size", "Balance", "Stiffness (RA)", "Pola senar", "Grip size"],
  c: ["Baca label raket dan jelaskan artinya ke pembeli", "Rekomendasikan raket untuk pemula, menengah, dan lanjut", "Tahu raket apa untuk keluhan tennis elbow"],
}, [
  t("raket-spek", "Membaca spek", {
    r: "Empat angka utama: berat, head size, balance, stiffness.",
    k: ["Unstrung", "sq in", "HL/HH", "RA", "16x19", "18x20"],
    isi: ["Berat (tanpa senar): <285 g ringan, 285–305 g menengah, >305 g berat.", "Head size: 95–98 sq in kontrol, 100 seimbang, 102+ power dan memaafkan.", "Balance: head light (HL) lincah dan kontrol, head heavy (HH) power.", "Stiffness (RA): tinggi = power tapi getaran lebih besar, rendah = nyaman.", "Pola senar 16x19 = spin dan power, 18x20 = kontrol."],
    c: ["Jelaskan beda head 98 dan 100", "Jelaskan arti RA tinggi"],
  }),
  t("raket-level", "Cocok untuk siapa", {
    r: "Petakan spek ke level pemain.",
    k: ["Pemula", "Menengah", "Lanjut", "Junior", "Tennis elbow"],
    isi: ["Pemula: ringan, head 100+.", "Menengah: 285–300 g, head 100.", "Lanjut: 300 g+, head 95–98, pola 18x20 untuk kontrol.", "Junior: panjang 21–26 inci sesuai tinggi anak.", "Tennis elbow: raket lentur (RA rendah) + senar lembut, tension lebih rendah."],
    c: ["Rekomendasikan raket untuk anak 8 tahun"],
  }),
  t("raket-grip", "Ukuran grip", {
    j: "saran",
    r: "Grip yang salah ukuran membuat lengan cepat lelah.",
    k: ["G1–G4", "4 1/8–4 1/2", "Overgrip"],
    isi: ["Kebanyakan dewasa Asia pakai G2.", "Lebih baik grip sedikit kecil lalu ditambah overgrip daripada kebesaran."],
    c: ["Bisa memilih grip size untuk pembeli"],
  }),
]);

const RAKET_MEREK = t("raket-merek", "Raket per merek", {
  j: "saran",
  r: "Lini raket yang ada di toko. Selalu cek label berat, head size, dan balance.",
  k: ["Head", "Yonex", "Babolat", "Wilson", "Solinco", "Dunlop", "Prince"],
  c: ["Sebutkan lini power, spin, dan kontrol dari tiap merek besar"],
}, [
  t("rm-head", "Head", { r: "Lini lengkap dari junior sampai pro.", k: ["Speed", "Extreme", "Gravity", "Boom", "Junior"], isi: ["Speed: serba bisa, kontrol dan power seimbang (seri Sinner).", "Extreme: spin, head 100, pola terbuka.", "Gravity: kontrol dan feel, head besar, lentur, head light.", "Boom: power dan nyaman.", "Junior (Paw, Jannik): raket anak."], c: ["Rekomendasikan Head untuk pemain topspin"] }),
  t("rm-yonex", "Yonex", { r: "Ezone untuk power-nyaman, Vcore untuk spin.", k: ["Ezone", "Vcore", "Junior"], isi: ["Ezone: power dan nyaman, sweet spot luas. Versi L lebih ringan.", "Vcore: spin dan kontrol.", "Seri lain: cek spek di label sebelum merekomendasikan."], c: ["Bedakan Ezone dan Vcore"] }),
  t("rm-babolat", "Babolat", { r: "Pure Drive, Pure Aero, Pure Strike.", k: ["Pure Drive", "Pure Aero", "Pure Strike"], isi: ["Pure Drive: power, populer, cenderung kaku.", "Pure Aero: spin (Nadal/Alcaraz).", "Pure Strike: kontrol untuk pemain agresif."], c: ["Jelaskan kenapa Pure Drive kurang cocok untuk tennis elbow"] }),
  t("rm-wilson", "Wilson", { r: "Blade untuk kontrol, Ultra untuk power.", k: ["Blade", "Ultra"], isi: ["Blade: kontrol dan feel, lentur.", "Ultra: power, ramah untuk menengah."], c: ["Rekomendasikan Wilson untuk pemain menengah"] }),
  t("rm-lain", "Solinco, Dunlop, Prince", { j: "opsional", r: "Merek pelengkap.", k: ["Whiteout", "Blackout", "FX", "SX", "CX", "Beast"], isi: ["Solinco Whiteout: kontrol. Blackout: power dan spin.", "Dunlop FX: power. SX: spin. CX: kontrol.", "Prince Beast: power, sweet spot luas."], c: ["Tahu arti FX/SX/CX di Dunlop"] }),
]);

const SENAR = t("senar", "Senar & jasa senar", {
  r: "Senar adalah 'mesin' raket. Jasa senar = pemasukan rutin dan alasan pelanggan kembali ke toko.",
  k: ["Polyester", "Multifilament", "Synthetic gut", "Natural gut", "Hybrid", "Tension"],
  c: ["Jelaskan 4 jenis senar dan untuk siapa", "Sarankan tension dari keluhan pembeli", "Bisa mencatat order jasa senar dengan lengkap"],
}, [
  t("senar-jenis", "Jenis senar", { r: "Jenis senar lebih penting dari merek.", k: ["Poly", "Multi", "Synthetic gut", "Natural gut", "Hybrid"], isi: ["Polyester: kaku, kontrol dan spin, tension cepat turun. Untuk pemain kuat yang sering ganti senar.", "Multifilament: lembut, nyaman, ramah lengan.", "Synthetic gut: murah, serba bisa, untuk pemula.", "Natural gut: paling nyaman dan mahal.", "Hybrid: poly di main + multi di cross."], c: ["Rekomendasikan senar untuk pemula dan untuk pemain topspin"] }),
  t("senar-tension", "Tension", { r: "Tension rendah = power dan nyaman, tinggi = kontrol.", k: ["lbs/kg", "Rentang raket", "Tension loss"], isi: ["Ikuti rentang tension yang tertulis di raket.", "Keluhan lengan → turunkan tension, pakai senar lembut.", "Senar poly sebaiknya diganti rutin walau belum putus."], c: ["Jelaskan kenapa senar poly perlu diganti walau belum putus"] }),
  t("senar-jasa", "Alur jasa senar", { r: "Catat lengkap supaya tidak salah pasang.", k: ["Nota jasa", "Counter mesin", "Nama & WA"], isi: ["Catat: raket, senar, tension, nama dan WA pelanggan.", "Jasa senar masuk nota POS sebagai item jasa.", "Mesin senar punya counter per cabang di Hub."], c: ["Bisa membuat nota jasa senar di POS"] }),
]);

const SENAR_MEREK = t("senar-merek", "Senar yang ada di toko", {
  j: "saran",
  r: "Kelompokkan dulu jenisnya, baru merek.",
  k: ["Luxilon", "Yonex Poly Tour", "Solinco", "Babolat RPM", "Volkl Cyclone", "Yonex Rexis"],
  c: ["Sebutkan 3 poly populer dan 1 senar nyaman dari stok toko"],
}, [
  t("snm-poly", "Polyester populer", { r: "Pilihan poly dari patokan sampai terjangkau.", k: ["ALU Power", "4G", "Poly Tour", "Hyper-G", "Tour Bite", "RPM Blast", "Cyclone"], isi: ["Luxilon ALU Power: patokan poly kontrol, tension cepat turun. Luxilon 4G: lebih tahan tension.", "Yonex Poly Tour (Pro, Strike, Rev): serba bisa, Pro lebih lembut.", "Solinco Hyper-G: spin dan kontrol. Tour Bite: bersegi, spin tajam. Confidential: tahan tension. Mach-10: lebih lembut.", "Babolat RPM Blast dan Volkl Cyclone: bersegi untuk spin.", "Toroline, Signum Pro, Tecnifibre Razor, Grapplesnake, MSV, Head Hawk, Toalson, Deshibeli: pilihan lain dengan harga beragam."], c: ["Bandingkan ALU Power dan Hyper-G"] }),
  t("snm-nyaman", "Senar nyaman", { r: "Untuk pemula dan pemain dengan keluhan lengan.", k: ["Rexis", "Synthetic gut", "Hybrid"], isi: ["Yonex Rexis: multifilament nyaman.", "Babolat / Volkl synthetic gut: murah dan serba bisa.", "Keluhan lengan: multifilament atau hybrid, tension lebih rendah."], c: ["Rekomendasikan senar untuk tennis elbow"] }),
]);

const BOLA = t("bola", "Bola & aksesoris", {
  r: "Barang kecil yang paling sering jadi upsell dan alasan pelanggan rutin datang.",
  k: ["Stage 1/2/3", "Extra Duty", "Isi 4", "Isi 12", "Overgrip", "Dampener"],
  c: ["Jelaskan bola stage untuk anak", "Selalu menawarkan 1 aksesoris di setiap penjualan sepatu/raket"],
}, [
  t("bola-jenis", "Bola", { r: "Bola dewasa vs bola transisi anak.", k: ["Stage 3 (merah)", "Stage 2 (oranye)", "Stage 1 (hijau)", "Extra Duty", "Regular Duty"], isi: ["Stage 3/2/1: bola anak, lebih lambat dan lembut. Stage 3 paling lambat.", "Extra Duty: untuk hard court. Regular Duty: clay/indoor.", "Dunlop ATP: bola resmi turnamen ATP. Nassau: Championship, Extra Duty, Smash, dan Stage.", "Isi 4 per tabung, isi 12 per pak."], c: ["Rekomendasikan bola untuk anak 7 tahun"] }),
  t("aksesoris", "Aksesoris", { r: "Pelengkap yang menaikkan nilai nota.", k: ["Overgrip", "Dampener", "Kaos kaki", "Wristband", "Tas raket"], isi: ["Jual raket → tawarkan senar + overgrip.", "Jual sepatu → tawarkan kaos kaki tenis.", "Pemain rutin → tawarkan bola isi 12 dan tas raket."], c: ["Sebutkan pasangan upsell untuk sepatu dan raket"] }),
]);

const CARA_JUAL = t("cara-jual", "Cara menjual", {
  r: "Pengetahuan produk baru berguna kalau dipakai dengan cara yang benar: gali kebutuhan, rekomendasi 1+1, upsell, jawab keberatan.",
  k: ["Gali kebutuhan", "Rekomendasi 1+1", "Upsell", "Keberatan", "Follow up WA"],
  c: ["Melayani 1 pembeli dengan alur gali → rekomendasi → upsell", "Menjawab keberatan 'kemahalan' tanpa langsung kasih diskon"],
}, [
  t("gali", "Gali kebutuhan", { r: "Dengarkan dulu, jangan langsung tunjuk barang termahal.", k: ["Level", "Lapangan", "Frekuensi", "Keluhan", "Budget"], isi: ["Tanya: level main, lapangan, frekuensi, keluhan alat sekarang, budget.", "Ulangi kebutuhan pembeli dengan kalimatmu sendiri sebelum merekomendasikan."], c: ["Bisa menggali kebutuhan dalam 5 pertanyaan"] }),
  t("rekomendasi", "Rekomendasi 1 + 1", { r: "1 pilihan utama + 1 alternatif.", k: ["Pilihan utama", "Alternatif", "Bahasa pembeli"], isi: ["Alternatif bisa lebih murah atau lebih tinggi.", "Jelaskan alasan dengan bahasa pembeli, bukan sekadar angka spek."], c: ["Bisa menjelaskan alasan rekomendasi tanpa istilah teknis"] }),
  t("upsell", "Upsell", { r: "Tawarkan yang memang dibutuhkan.", k: ["Kaos kaki", "Senar", "Overgrip", "Bola isi 12"], isi: ["POS memberi saran barang pelengkap di keranjang: pakai.", "Satu tawaran per transaksi cukup, jangan memaksa."], c: ["Pakai saran barang di POS minimal 1x per hari"] }),
  t("keberatan", "Menjawab keberatan", { j: "saran", r: "Keberatan = pembeli masih tertarik.", k: ["Kemahalan", "Pikir dulu", "Bandingkan online"], isi: ["'Kemahalan' → bandingkan umur pakai, garansi, kenyamanan.", "'Mau pikir dulu' → simpan WA (wajib di nota), kirim info lanjutan.", "'Di online lebih murah' → harga resmi sama, di toko bisa coba langsung dan ada layanan senar."], c: ["Bisa menjawab 3 keberatan umum"] }),
]);

const SKRIP = t("skrip", "Contoh percakapan", {
  j: "saran",
  r: "Pola percakapan untuk ditiru, bukan dihafal.",
  k: ["Sepatu", "Raket", "Jasa senar"],
  c: ["Praktik roleplay jual sepatu dengan Head Branch"],
}, [
  t("skrip-sepatu", "Pembeli cari sepatu", { r: "Alur jual sepatu dari sapaan sampai upsell.", isi: ["Sales: 'Biasa main di lapangan apa, kak? Seminggu berapa kali?'", "Pembeli: 'Hard court, 3 kali.'", "Sales: 'Ukuran sepatu sehari-hari berapa, merek apa? Kakinya termasuk lebar?'", "Sales: 'Untuk 3x seminggu di hard court saya sarankan Gel-Resolution, solnya awet dan stabil. Kalau mau lebih ringan ada Solution Speed.'", "Sales: 'Mau sekalian kaos kaki tenisnya? Lebih empuk dan tidak lecet.'"], c: ["Roleplay skrip ini sekali"] }),
  t("skrip-raket", "Pembeli cari raket", { r: "Alur jual raket.", isi: ["Tanya: sudah berapa lama main, raket sekarang apa, keluhan apa.", "Pemula → raket ringan head 100+. Keluhan lengan → raket lentur + senar nyaman.", "Tawarkan pasang senar langsung + overgrip."], c: ["Roleplay skrip ini sekali"] }),
]);

// ================= SOP =================
const SOP_POS = t("sop-pos", "SOP kasir (POS)", {
  r: "Semua transaksi toko lewat Tirtonic POS. Salah pilih sales = bonus salah orang; salah metode bayar = selisih kas.",
  k: ["Pilih sales", "Scan/RFID", "No. WA wajib", "Diskon F2", "Bayar F4", "Tahan F8", "Tutup kasir"],
  c: ["Membuat 1 transaksi lengkap tanpa bantuan", "Tahu batas diskon tanpa persetujuan (5%)", "Menutup kasir dengan kas buta"],
}, [
  t("pos-transaksi", "Transaksi", { r: "Urutan transaksi yang benar.", k: ["Sales", "Scan", "No. WA", "Diskon", "Metode bayar"], isi: ["Pilih sales (bonus masuk ke sales yang dipilih).", "Scan barcode / RFID / cari nama. Cek label stok cabang di bawah nama barang.", "No. WA pelanggan wajib.", "Diskon (F2) sampai 5% bebas; di atas itu wajib persetujuan Owner lewat WA.", "Bayar (F4): Tunai, Debit/Kredit EDC (pilih bank), Transfer, QRIS, atau Split."], c: ["Transaksi split tunai + QRIS"] }),
  t("pos-tahan", "Tahan & nota online", { r: "Melayani beberapa pembeli dan mencetak pesanan online.", k: ["Tahan F8", "Nota online"], isi: ["Tahan (F8) menyimpan keranjang sementara.", "Nota online = pesanan marketplace/web yang ditugaskan ke cabang ini: cetak lalu packing."], c: ["Mencetak 1 nota online"] }),
  t("pos-tutup", "Tutup kasir", { r: "Akhir shift.", k: ["Kas buta", "Rekap EDC/QRIS"], isi: ["Hitung uang laci tanpa melihat angka sistem.", "Rekap EDC/QRIS/transfer terkirim otomatis."], c: ["Tutup kasir tanpa selisih"] }),
  t("pos-minta", "Minta barang cabang lain", { j: "saran", r: "Barang kosong di cabang tapi ada di cabang lain.", k: ["Minta barang ke gudang"], isi: ["Menu POS → Minta barang ke gudang → WMS memproses pindah barang."], c: ["Membuat 1 permintaan barang"] }),
]);

const SOP_ONLINE = t("sop-online", "SOP pesanan online", {
  r: "Pesanan marketplace (Shopee, Tokopedia/TikTok, Blibli) dan tirtonic.com masuk ke Hub dan grup WA. Cabang penyiap ditentukan dengan membalas notifikasi.",
  k: ["Grup WA", "Balas nama cabang", "Nota online", "Inbox", "Pre-order", "Status WA"],
  c: ["Menentukan cabang penyiap dengan membalas grup", "Memisah pesanan ke 2 cabang lewat balasan foto", "Membalas chat Inbox dalam jam kerja"],
}, [
  t("online-cabang", "Tentukan cabang penyiap", { r: "Tanpa balasan, nota tidak muncul di POS mana pun.", k: ["Balas pesan utama", "Balas foto produk"], isi: ["Setiap pesanan → notifikasi grup WA + foto tiap produk.", "Balas pesan utama dengan nama cabang (Jogja/Solo/Semarang) → seluruh pesanan ke cabang itu.", "Balas foto produk → hanya produk itu ke cabang itu (pesanan dipisah).", "Cek semua produk di pesanan sudah punya cabang."], c: ["Pisahkan 1 pesanan 2 produk ke 2 cabang"] }),
  t("online-inbox", "Inbox & chat", { r: "WA, IG, dan chat marketplace di satu tempat.", k: ["Inbox", "Bot malam", "Link pesanan"], isi: ["Bot malam membalas 21.00–09.00; pagi cek ulang chat yang dibalas bot.", "Pesanan dari chat: buat link tirtonic.com/o/{kode}, pembeli transfer dengan kode unik."], c: ["Membuat 1 link pesanan dari Inbox"] }),
  t("online-po", "Pre-order", { j: "saran", r: "Pantau PO sampai barang tiba.", k: ["Halaman Pre-Order", "Estimasi"], isi: ["Halaman Pre-Order: semua transaksi PO + produk PO.", "Sampaikan estimasi tiba ke pembeli."], c: ["Tahu status semua PO aktif"] }),
  t("online-status", "Status WA", { j: "saran", r: "Target konten harian.", k: ["10 konten/hari"], isi: ["10 konten per OS per hari dari menu Status WA."], c: ["Memenuhi target Status WA seminggu"] }),
]);

const SOP_STOK = t("sop-stok", "SOP stok & gudang", {
  r: "Stok yang benar = tidak ada jual barang kosong. Semua perubahan stok lewat Hub supaya Accurate, POS, marketplace, dan web ikut benar.",
  k: ["Produk Accurate", "Tambah produk", "Edit stok", "Pindah barang", "RFID", "Opname"],
  c: ["Menambah produk baru lengkap dengan varian", "Mengoreksi stok lewat Edit stok", "Memproses 1 pindah barang sampai diterima"],
}, [
  t("stok-produk", "Produk baru", { r: "Dari Hub ke Accurate.", k: ["Varian", "Barcode", "Stok awal", "Modal"], isi: ["Produk Accurate → Tambah produk: varian, harga, barcode, stok awal per cabang.", "Harga modal boleh kosong: stok ditahan sampai Finance mengisi di Modal Produk.", "Lalu Pasangkan Tag RFID (sementara semua tag masuk Jogja)."], c: ["Menambah 1 produk 3 ukuran"] }),
  t("stok-edit", "Edit stok", { r: "Koreksi stok per gudang.", k: ["Penyesuaian Persediaan"], isi: ["Produk Accurate → Edit stok → otomatis jadi Penyesuaian Persediaan di Accurate.", "Jangan input penyesuaian manual di Accurate (dobel)."], c: ["Mengoreksi 1 stok"] }),
  t("stok-pindah", "Pindah barang", { r: "Antar cabang dengan dus ber-QR.", k: ["QR dus", "Mengetahui", "Transit"], isi: ["Permintaan dari POS → WMS → kirim per dus dengan label QR → penerima scan QR + foto dus.", "Kepala cabang asal dan tujuan tap Mengetahui.", "Jangan catat Pemindahan Barang manual di Accurate."], c: ["Mengirim 1 dus pindah barang"] }),
  t("stok-opname", "Opname & Cek SKU", { j: "saran", r: "Mencocokkan fisik dengan sistem.", k: ["Opname", "Cek SKU", "Scan barcode"], isi: ["Stock opname dari menu WMS.", "Cek SKU: konfirmasi barang yang SKU-nya ragu dengan scan barcode."], c: ["Ikut 1 sesi opname"] }),
]);

const SOP_FINANCE = t("sop-finance", "SOP Finance", {
  r: "Uang masuk/keluar, harga modal, refund, dan payroll.",
  k: ["Modal Produk", "Daily Sales", "Cek Transfer", "Refund", "Payroll"],
  c: ["Mengisi modal produk yang tertahan", "Mencocokkan Daily Sales dengan Tutup Kasir"],
}, [
  t("fin-modal", "Modal Produk", { r: "Stok tertahan sampai modal diisi.", k: ["Stok tertahan"], isi: ["Isi harga modal produk baru; setelah diisi stok masuk Accurate."], c: ["Mengosongkan antrean Modal Produk"] }),
  t("fin-kas", "Daily & monthly sales", { r: "Kontrol harian.", k: ["Tutup Kasir", "Cek Transfer"], isi: ["Cek Daily Sales dan Tutup Kasir tiap cabang.", "Cek Transfer untuk pembayaran transfer/kode unik."], c: ["Menemukan 1 selisih dan penyebabnya"] }),
  t("fin-refund", "Refund & retur", { j: "saran", r: "Bersama OS.", k: ["Refund Website", "Retur Shopee"], isi: ["Refund Website diproses bersama OS.", "Retur Shopee: cek dana dan barang kembali."], c: ["Memproses 1 refund"] }),
  t("fin-payroll", "Payroll", { j: "saran", r: "Gaji bulanan.", k: ["Kasbon", "Telat", "Payslip"], isi: ["Gaji bulanan, kasbon via ACC, telat proporsional, payslip."], c: ["Menjalankan payroll 1 bulan"] }),
]);

const SOP_STUDIO = t("sop-studio", "SOP Studio", {
  r: "Konten yang menjual produk yang benar-benar ada di toko, dengan harga dan stok yang benar.",
  k: ["Produk Master", "Produk web", "Status WA", "Instagram", "Banner POS", "Iklan"],
  c: ["Mengecek harga dan stok sebelum posting", "Membuat produk web baru lengkap"],
}, [
  t("studio-produk", "Produk Master & web", { r: "Produk web baru langsung tayang di tirtonic.com.", k: ["Foto", "Varian", "Harga"], isi: ["Foto dan deskripsi di Produk Master.", "Produk web tanpa harga bisa terbeli gratis: selalu cek harga."], c: ["Mengecek 10 produk web tidak ada yang harga 0"] }),
  t("studio-konten", "Konten & iklan", { r: "Saluran konten.", k: ["Status WA", "Instagram", "Banner", "Iklan"], isi: ["Status WA, Instagram, Banner Layar POS, Iklan."], c: ["Membuat 1 banner POS"] }),
]);

const SOP_HR = t("sop-hr", "SOP HR", {
  r: "Orang, jadwal, dan aturan.",
  k: ["Jadwal Kerja", "Pengajuan", "Rekrutmen", "Onboarding"],
  c: ["Menyusun jadwal 1 bulan", "Memproses pengajuan dalam 1 hari kerja"],
}, [
  t("hr-jadwal", "Jadwal & pengajuan", { r: "Jadwal bulanan dan pengajuan.", k: ["Jadwal", "Cuti", "Lembur", "Reimburse", "Kasbon"], isi: ["Jadwal Kerja bulanan, Pengajuan Masuk (cuti, lembur, reimburse, kasbon)."], c: ["Menyetujui 1 pengajuan"] }),
  t("hr-rekrut", "Rekrutmen & onboarding", { r: "Karyawan baru menyelesaikan roadmap SDM++ di minggu pertama.", k: ["Rekrutmen", "SDM++"], isi: ["Pastikan karyawan baru membuka SDM++ di hari pertama."], c: ["Onboarding 1 karyawan dengan SDM++"] }),
]);

const LEAD = t("lead", "Memimpin toko", {
  r: "Head Branch bertanggung jawab atas stok, kasir, dan kemampuan tim di cabangnya.",
  k: ["Kontrol harian", "Mengetahui", "Buddy", "Progres SDM++"],
  c: ["Mengecek tutup kasir dan nota online setiap hari", "Memasangkan buddy untuk sales yang tertinggal"],
}, [
  t("lead-kontrol", "Kontrol harian", { r: "Rutinitas harian kepala cabang.", k: ["Tutup Kasir", "Nota online", "Mengetahui"], isi: ["Cek Tutup Kasir dan selisih kas.", "Pastikan nota online cabang tercetak dan terkirim hari itu.", "Tap Mengetahui untuk setiap pindah barang."], c: ["Seminggu tanpa nota online tertinggal"] }),
  t("lead-tim", "Membimbing tim", { r: "Naikkan kemampuan tim secara merata.", k: ["Buddy", "Roleplay", "SDM++"], isi: ["Pantau progres SDM++ tiap sales.", "Jadikan sales terkuat di tiap kategori sebagai buddy.", "Roleplay skrip penjualan seminggu sekali."], c: ["Mengadakan 1 sesi roleplay"] }),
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

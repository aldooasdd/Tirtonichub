INSERT INTO "Role" ("id", "code", "name") VALUES ('role_finance_uji', 'FINANCE_UJI', 'Finance (uji coba)'), ('role_wms_uji', 'WMS_UJI', 'WMS (uji coba)'), ('role_kasir_uji', 'KASIR_UJI', 'Kasir (uji coba)') ON CONFLICT ("code") DO NOTHING;

-- CreateTable
CREATE TABLE "AkAkun" (
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "tipe" TEXT NOT NULL,
    "induk" TEXT,
    "mataUang" TEXT NOT NULL DEFAULT 'IDR',
    "saldoAwal" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "aktif" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "AkAkun_pkey" PRIMARY KEY ("kode")
);

-- CreateTable
CREATE TABLE "AkSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,

    CONSTRAINT "AkSetting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "AkJurnal" (
    "id" TEXT NOT NULL,
    "no" TEXT NOT NULL,
    "tanggal" TIMESTAMP(3) NOT NULL,
    "ket" TEXT NOT NULL,
    "sumber" TEXT NOT NULL,
    "refId" TEXT,
    "cabang" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AkJurnal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AkJurnalBaris" (
    "id" TEXT NOT NULL,
    "jurnalId" TEXT NOT NULL,
    "akun" TEXT NOT NULL,
    "debit" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "kredit" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "ket" TEXT,

    CONSTRAINT "AkJurnalBaris_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AkPemasok" (
    "id" TEXT NOT NULL,
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "mataUang" TEXT NOT NULL DEFAULT 'IDR',
    "termin" TEXT,
    "npwp" TEXT,

    CONSTRAINT "AkPemasok_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AkFaktur" (
    "id" TEXT NOT NULL,
    "jenis" TEXT NOT NULL,
    "no" TEXT NOT NULL,
    "pihak" TEXT NOT NULL,
    "tanggal" TIMESTAMP(3) NOT NULL,
    "jatuhTempo" TIMESTAMP(3),
    "total" DECIMAL(20,2) NOT NULL,
    "sisaAwal" DECIMAL(20,2),
    "ket" TEXT,
    "awal" BOOLEAN NOT NULL DEFAULT false,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AkFaktur_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AkBayar" (
    "id" TEXT NOT NULL,
    "fakturId" TEXT NOT NULL,
    "tanggal" TIMESTAMP(3) NOT NULL,
    "jumlah" DECIMAL(20,2) NOT NULL,
    "akunKas" TEXT NOT NULL,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AkBayar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AkAset" (
    "id" TEXT NOT NULL,
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "kategori" TEXT,
    "cabang" TEXT,
    "qty" INTEGER NOT NULL DEFAULT 1,
    "tglPakai" TIMESTAMP(3) NOT NULL,
    "harga" DECIMAL(20,2) NOT NULL,
    "nilaiSisa" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "umurBulan" INTEGER NOT NULL,
    "akunAset" TEXT NOT NULL,
    "akunAkum" TEXT NOT NULL,
    "akunBeban" TEXT NOT NULL,
    "aktif" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "AkAset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AkJurnal_no_key" ON "AkJurnal"("no");

-- CreateIndex
CREATE INDEX "AkJurnal_tanggal_idx" ON "AkJurnal"("tanggal");

-- CreateIndex
CREATE UNIQUE INDEX "AkJurnal_sumber_refId_key" ON "AkJurnal"("sumber", "refId");

-- CreateIndex
CREATE INDEX "AkJurnalBaris_akun_idx" ON "AkJurnalBaris"("akun");

-- CreateIndex
CREATE INDEX "AkJurnalBaris_jurnalId_idx" ON "AkJurnalBaris"("jurnalId");

-- CreateIndex
CREATE UNIQUE INDEX "AkPemasok_kode_key" ON "AkPemasok"("kode");

-- CreateIndex
CREATE INDEX "AkFaktur_jenis_tanggal_idx" ON "AkFaktur"("jenis", "tanggal");

-- CreateIndex
CREATE UNIQUE INDEX "AkFaktur_jenis_no_key" ON "AkFaktur"("jenis", "no");

-- CreateIndex
CREATE INDEX "AkBayar_fakturId_idx" ON "AkBayar"("fakturId");

-- CreateIndex
CREATE UNIQUE INDEX "AkAset_kode_key" ON "AkAset"("kode");

-- AddForeignKey
ALTER TABLE "AkJurnalBaris" ADD CONSTRAINT "AkJurnalBaris_jurnalId_fkey" FOREIGN KEY ("jurnalId") REFERENCES "AkJurnal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AkJurnalBaris" ADD CONSTRAINT "AkJurnalBaris_akun_fkey" FOREIGN KEY ("akun") REFERENCES "AkAkun"("kode") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AkBayar" ADD CONSTRAINT "AkBayar_fakturId_fkey" FOREIGN KEY ("fakturId") REFERENCES "AkFaktur"("id") ON DELETE CASCADE ON UPDATE CASCADE;


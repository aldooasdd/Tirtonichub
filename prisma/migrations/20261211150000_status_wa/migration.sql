-- CreateTable
CREATE TABLE "StatusPaket" (
    "id" TEXT NOT NULL,
    "tanggal" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "postedAt" TIMESTAMP(3),
    "postedById" TEXT,
    "ingatPagi" TIMESTAMP(3),
    "ingatSiang" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StatusPaket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StatusItem" (
    "id" TEXT NOT NULL,
    "paketId" TEXT NOT NULL,
    "urutan" INTEGER NOT NULL,
    "jenis" TEXT NOT NULL,
    "produkKey" TEXT,
    "label" TEXT NOT NULL,
    "judul" TEXT NOT NULL,
    "harga" TEXT,
    "hargaCoret" TEXT,
    "foto" TEXT,
    "caption" TEXT NOT NULL,

    CONSTRAINT "StatusItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StatusMateri" (
    "id" TEXT NOT NULL,
    "jenis" TEXT NOT NULL,
    "judul" TEXT NOT NULL,
    "isi" TEXT,
    "produkKey" TEXT,
    "harga" INTEGER,
    "hargaNormal" INTEGER,
    "nama" TEXT,
    "kota" TEXT,
    "fotoKey" TEXT,
    "mulai" DATE,
    "akhir" DATE,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StatusMateri_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StatusPaket_tanggal_branchId_key" ON "StatusPaket"("tanggal", "branchId");

-- CreateIndex
CREATE INDEX "StatusItem_paketId_idx" ON "StatusItem"("paketId");

-- CreateIndex
CREATE INDEX "StatusItem_produkKey_idx" ON "StatusItem"("produkKey");

-- CreateIndex
CREATE INDEX "StatusMateri_jenis_aktif_idx" ON "StatusMateri"("jenis", "aktif");

-- AddForeignKey
ALTER TABLE "StatusItem" ADD CONSTRAINT "StatusItem_paketId_fkey" FOREIGN KEY ("paketId") REFERENCES "StatusPaket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

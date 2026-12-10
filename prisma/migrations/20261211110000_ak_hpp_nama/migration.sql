-- Tabel AkHpp lama belum pernah terisi (impor pertama 0 barang cocok); buat ulang untuk pencocokan nama.
DROP TABLE "AkHpp";

-- CreateTable
CREATE TABLE "AkHpp" (
    "sku" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "kodeAcc" TEXT NOT NULL,
    "namaAcc" TEXT NOT NULL,
    "hpp" DECIMAL(20,2) NOT NULL,
    "skor" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL,
    "diputus" BOOLEAN NOT NULL DEFAULT false,
    "per" TEXT NOT NULL,

    CONSTRAINT "AkHpp_pkey" PRIMARY KEY ("sku")
);

-- CreateIndex
CREATE INDEX "AkHpp_status_idx" ON "AkHpp"("status");

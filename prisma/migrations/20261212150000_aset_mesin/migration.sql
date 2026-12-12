-- CreateTable
CREATE TABLE "Aset" (
    "id" TEXT NOT NULL,
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "jenis" TEXT NOT NULL,
    "merek" TEXT,
    "model" TEXT,
    "serial" TEXT,
    "branchId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'AKTIF',
    "tglBeli" DATE,
    "catatan" TEXT,
    "profil" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Aset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AsetPindah" (
    "id" TEXT NOT NULL,
    "asetId" TEXT NOT NULL,
    "dariBranchId" TEXT,
    "keBranchId" TEXT,
    "counterCabut" INTEGER,
    "counterPasang" INTEGER,
    "catatan" TEXT,
    "olehId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AsetPindah_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CounterMesin" (
    "id" TEXT NOT NULL,
    "asetId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "tanggal" DATE NOT NULL,
    "nilai" INTEGER NOT NULL,
    "nilaiAi" INTEGER,
    "foto" TEXT NOT NULL,
    "olehId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CounterMesin_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Aset_kode_key" ON "Aset"("kode");
CREATE INDEX "Aset_branchId_idx" ON "Aset"("branchId");
CREATE INDEX "AsetPindah_asetId_at_idx" ON "AsetPindah"("asetId", "at");
CREATE UNIQUE INDEX "CounterMesin_asetId_tanggal_key" ON "CounterMesin"("asetId", "tanggal");
CREATE INDEX "CounterMesin_branchId_tanggal_idx" ON "CounterMesin"("branchId", "tanggal");

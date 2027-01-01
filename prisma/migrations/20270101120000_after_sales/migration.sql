CREATE TABLE "AfterSales" (
    "id" TEXT NOT NULL,
    "tok" TEXT NOT NULL,
    "jenis" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'LINK',
    "notaNo" TEXT NOT NULL,
    "platform" TEXT,
    "branchId" TEXT,
    "nama" TEXT,
    "phone" TEXT,
    "total" INTEGER NOT NULL DEFAULT 0,
    "alasan" TEXT,
    "rekening" TEXT,
    "fotoKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notaKey" TEXT,
    "videoKey" TEXT,
    "catatan" TEXT,
    "nilai" INTEGER,
    "dibuatBy" TEXT NOT NULL,
    "diajukanAt" TIMESTAMP(3),
    "diterimaAt" TIMESTAMP(3),
    "diterimaBy" TEXT,
    "dicekAt" TIMESTAMP(3),
    "dicekBy" TEXT,
    "selesaiAt" TIMESTAMP(3),
    "selesaiBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AfterSales_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AfterSales_tok_key" ON "AfterSales"("tok");
CREATE INDEX "AfterSales_status_idx" ON "AfterSales"("status");
CREATE INDEX "AfterSales_notaNo_idx" ON "AfterSales"("notaNo");

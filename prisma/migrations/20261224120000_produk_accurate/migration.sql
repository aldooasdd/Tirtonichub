-- CreateTable
CREATE TABLE "ProdukAccurate" (
    "id" INTEGER NOT NULL,
    "no" TEXT NOT NULL,
    "upc" TEXT,
    "name" TEXT NOT NULL,
    "harga" INTEGER,
    "stok" JSONB NOT NULL DEFAULT '{}',
    "fotoAcc" TEXT,
    "fotoKey" TEXT,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProdukAccurate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProdukAccurate_upc_idx" ON "ProdukAccurate"("upc");

-- CreateTable
CREATE TABLE "StokCabang" (
    "sku" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StokCabang_pkey" PRIMARY KEY ("sku","branchId")
);

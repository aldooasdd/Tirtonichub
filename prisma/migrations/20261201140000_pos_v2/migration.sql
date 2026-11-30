ALTER TABLE "SalesReport" ADD COLUMN "discountNote" TEXT;

CREATE TABLE "PosApproval" (
  "id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "branchId" TEXT NOT NULL,
  "cashierId" TEXT NOT NULL,
  "phones" TEXT[],
  "data" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'MENUNGGU',
  "byPhone" TEXT,
  "byUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decidedAt" TIMESTAMP(3),
  CONSTRAINT "PosApproval_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PosApproval_status_createdAt_idx" ON "PosApproval"("status", "createdAt");

CREATE TABLE "PosQris" (
  "id" TEXT NOT NULL,
  "branchId" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "qrUrl" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "notaNo" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "paidAt" TIMESTAMP(3),
  CONSTRAINT "PosQris_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PosPromo" (
  "id" TEXT NOT NULL,
  "sku" TEXT NOT NULL,
  "nama" TEXT NOT NULL,
  "beli" INTEGER NOT NULL,
  "pct" INTEGER NOT NULL,
  "aktif" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PosPromo_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PosPromo_sku_idx" ON "PosPromo"("sku");

CREATE TABLE "PosShift" (
  "id" TEXT NOT NULL,
  "branchId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "sejak" TIMESTAMP(3) NOT NULL,
  "hitung" INTEGER NOT NULL,
  "sistem" INTEGER NOT NULL,
  "selisih" INTEGER NOT NULL,
  "catatan" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PosShift_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PosShift_branchId_createdAt_idx" ON "PosShift"("branchId", "createdAt");

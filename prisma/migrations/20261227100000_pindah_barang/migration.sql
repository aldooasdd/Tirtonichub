ALTER TABLE "Transfer" ADD COLUMN "dus" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "kurir" TEXT,
  ADD COLUMN "ongkir" INTEGER,
  ADD COLUMN "dibuka" JSONB,
  ADD COLUMN "tahuAsalBy" TEXT,
  ADD COLUMN "tahuAsalAt" TIMESTAMP(3),
  ADD COLUMN "tahuKeBy" TEXT,
  ADD COLUMN "tahuKeAt" TIMESTAMP(3),
  ADD COLUMN "ingat" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "accOut" TEXT,
  ADD COLUMN "accIn" TEXT,
  ADD COLUMN "accError" TEXT;

ALTER TABLE "TransferItem" ADD COLUMN "epcs" TEXT[] DEFAULT ARRAY[]::TEXT[];

CREATE TABLE "PermintaanBarang" (
  "id" TEXT NOT NULL,
  "branchId" TEXT NOT NULL,
  "sku" TEXT NOT NULL,
  "nama" TEXT NOT NULL,
  "qty" INTEGER NOT NULL,
  "alasan" TEXT NOT NULL,
  "pembeli" TEXT,
  "pembeliHp" TEXT,
  "catatan" TEXT,
  "status" TEXT NOT NULL DEFAULT 'DIMINTA',
  "transferId" TEXT,
  "dibuatBy" TEXT,
  "diprosesBy" TEXT,
  "kabarAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PermintaanBarang_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PermintaanBarang_status_createdAt_idx" ON "PermintaanBarang"("status", "createdAt");
CREATE INDEX "PermintaanBarang_transferId_idx" ON "PermintaanBarang"("transferId");

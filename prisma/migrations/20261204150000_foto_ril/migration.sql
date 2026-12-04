CREATE TABLE "FotoRil" (
  "id" TEXT NOT NULL,
  "produkKey" TEXT NOT NULL,
  "produkNama" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FotoRil_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FotoRil_produkKey_idx" ON "FotoRil"("produkKey");

CREATE TABLE "Opname" (
    "id" TEXT NOT NULL,
    "no" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "cakupan" TEXT NOT NULL DEFAULT 'SEMUA',
    "catatan" TEXT,
    "asing" JSONB,
    "dibuatBy" TEXT,
    "diajukanAt" TIMESTAMP(3),
    "disetujuiBy" TEXT,
    "disetujuiAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Opname_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Opname_no_key" ON "Opname"("no");
CREATE INDEX "Opname_status_createdAt_idx" ON "Opname"("status", "createdAt");

CREATE TABLE "OpnameItem" (
    "id" TEXT NOT NULL,
    "opnameId" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "harga" INTEGER NOT NULL DEFAULT 0,
    "sistem" INTEGER NOT NULL,
    "fisik" INTEGER NOT NULL DEFAULT 0,
    "dihitung" BOOLEAN NOT NULL DEFAULT false,
    "epcs" TEXT[] DEFAULT ARRAY[]::TEXT[],
    CONSTRAINT "OpnameItem_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "OpnameItem_opnameId_sku_key" ON "OpnameItem"("opnameId", "sku");
ALTER TABLE "OpnameItem" ADD CONSTRAINT "OpnameItem_opnameId_fkey" FOREIGN KEY ("opnameId") REFERENCES "Opname"("id") ON DELETE CASCADE ON UPDATE CASCADE;

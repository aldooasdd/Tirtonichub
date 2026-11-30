CREATE TABLE "Transfer" (
    "id" TEXT NOT NULL,
    "no" TEXT NOT NULL,
    "dariId" TEXT NOT NULL,
    "keId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "catatan" TEXT,
    "dibuatBy" TEXT,
    "dikirimBy" TEXT,
    "dikirimAt" TIMESTAMP(3),
    "diterimaBy" TEXT,
    "diterimaAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Transfer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Transfer_no_key" ON "Transfer"("no");
CREATE INDEX "Transfer_status_createdAt_idx" ON "Transfer"("status", "createdAt");

CREATE TABLE "TransferItem" (
    "id" TEXT NOT NULL,
    "transferId" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "qtyKirim" INTEGER NOT NULL,
    "qtyTerima" INTEGER,
    CONSTRAINT "TransferItem_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TransferItem_transferId_idx" ON "TransferItem"("transferId");
ALTER TABLE "TransferItem" ADD CONSTRAINT "TransferItem_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "Transfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

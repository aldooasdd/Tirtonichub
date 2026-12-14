-- AlterTable
ALTER TABLE "MarketplaceOrder" ADD COLUMN "branchId" TEXT,
ADD COLUMN "notaAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "MarketplaceOrder_branchId_idx" ON "MarketplaceOrder"("branchId");

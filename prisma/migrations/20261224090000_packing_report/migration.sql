-- CreateTable
CREATE TABLE "PackingReport" (
    "id" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "branchId" TEXT,
    "photoKeys" TEXT[],
    "note" TEXT,
    "cek" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PackingReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PackingReport_createdAt_idx" ON "PackingReport"("createdAt");

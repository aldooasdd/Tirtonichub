CREATE TABLE "WmsDok" (
    "id" TEXT NOT NULL,
    "no" TEXT NOT NULL,
    "jenis" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "pihak" TEXT,
    "ref" TEXT,
    "catatan" TEXT,
    "items" JSONB NOT NULL,
    "userId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WmsDok_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WmsDok_no_key" ON "WmsDok"("no");
CREATE INDEX "WmsDok_jenis_at_idx" ON "WmsDok"("jenis", "at");

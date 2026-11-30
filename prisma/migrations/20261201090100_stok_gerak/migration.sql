INSERT INTO "Role" ("id", "code", "name") VALUES ('role_wms', 'WMS', 'WMS') ON CONFLICT ("code") DO NOTHING;

CREATE TABLE "StokGerak" (
    "id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "nama" TEXT,
    "branchId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "jenis" TEXT NOT NULL,
    "refType" TEXT,
    "refId" TEXT,
    "sebelum" INTEGER,
    "sesudah" INTEGER,
    "sinkron" JSONB,
    "gagal" BOOLEAN NOT NULL DEFAULT false,
    "userId" TEXT,
    "catatan" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StokGerak_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StokGerak_sku_branchId_at_idx" ON "StokGerak"("sku", "branchId", "at");
CREATE INDEX "StokGerak_at_idx" ON "StokGerak"("at");
CREATE INDEX "StokGerak_refType_refId_idx" ON "StokGerak"("refType", "refId");

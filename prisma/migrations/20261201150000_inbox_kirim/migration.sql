CREATE TABLE "InboxKirim" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "kanal" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "phone" TEXT,
    "nama" TEXT,
    "sku" TEXT NOT NULL,
    "produk" TEXT NOT NULL,
    "harga" INTEGER NOT NULL,
    "aksi" TEXT NOT NULL,
    "closing" BOOLEAN,
    "sumber" TEXT,
    "ref" TEXT,
    "omzet" INTEGER,
    "closingAt" TIMESTAMP(3),
    CONSTRAINT "InboxKirim_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "InboxKirim_at_idx" ON "InboxKirim"("at");
CREATE INDEX "InboxKirim_target_idx" ON "InboxKirim"("target");

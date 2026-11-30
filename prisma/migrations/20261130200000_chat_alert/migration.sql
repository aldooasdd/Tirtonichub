CREATE TABLE "ChatAlert" (
    "id" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "threadKey" TEXT NOT NULL,
    "dir" TEXT NOT NULL,
    "akun" TEXT NOT NULL,
    "kontak" TEXT NOT NULL,
    "nama" TEXT,
    "text" TEXT NOT NULL,
    "temuan" JSONB NOT NULL,
    "userId" TEXT,
    "metaId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'BARU',
    "catatan" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChatAlert_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ChatAlert_metaId_key" ON "ChatAlert"("metaId");
CREATE INDEX "ChatAlert_status_createdAt_idx" ON "ChatAlert"("status", "createdAt");

-- CreateTable
CREATE TABLE "Klaim" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "jenis" TEXT NOT NULL,
    "tanggal" DATE NOT NULL,
    "jam" DOUBLE PRECISION,
    "jumlah" INTEGER,
    "ket" TEXT NOT NULL,
    "kegiatan" TEXT,
    "fotoKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewBy" TEXT,
    "reviewAt" TIMESTAMP(3),
    "catatan" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Klaim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Klaim_userId_jenis_idx" ON "Klaim"("userId", "jenis");

-- CreateIndex
CREATE INDEX "Klaim_jenis_status_idx" ON "Klaim"("jenis", "status");

-- AddForeignKey
ALTER TABLE "Klaim" ADD CONSTRAINT "Klaim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

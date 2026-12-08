ALTER TABLE "AfiliasiPesanan" ADD COLUMN "withdrawId" TEXT;

CREATE TABLE "AfiliasiWithdraw" (
    "id" TEXT NOT NULL,
    "afiliatorId" TEXT NOT NULL,
    "jumlah" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'MENUNGGU',
    "catatan" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "diputusAt" TIMESTAMP(3),
    "diputusOleh" TEXT,
    CONSTRAINT "AfiliasiWithdraw_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AfiliasiWithdraw_afiliatorId_idx" ON "AfiliasiWithdraw"("afiliatorId");
CREATE INDEX "AfiliasiWithdraw_status_idx" ON "AfiliasiWithdraw"("status");
ALTER TABLE "AfiliasiWithdraw" ADD CONSTRAINT "AfiliasiWithdraw_afiliatorId_fkey" FOREIGN KEY ("afiliatorId") REFERENCES "Afiliator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

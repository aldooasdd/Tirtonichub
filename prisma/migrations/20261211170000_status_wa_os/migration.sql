-- Paket Status WA per Order Specialist (bukan per cabang). Paket lama dihapus: susun ulang otomatis.
DELETE FROM "StatusPaket";
ALTER TABLE "StatusPaket" RENAME COLUMN "branchId" TO "userId";
ALTER INDEX "StatusPaket_tanggal_branchId_key" RENAME TO "StatusPaket_tanggal_userId_key";

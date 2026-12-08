CREATE TABLE "Afiliator" (
    "id" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "alamat" TEXT NOT NULL,
    "waNumber" TEXT NOT NULL,
    "bank" TEXT NOT NULL,
    "noRekening" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disetujuiAt" TIMESTAMP(3),
    "disetujuiOleh" TEXT,
    CONSTRAINT "Afiliator_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Afiliator_waNumber_key" ON "Afiliator"("waNumber");

CREATE TABLE "AfiliatorSesi" (
    "id" TEXT NOT NULL,
    "afiliatorId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AfiliatorSesi_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AfiliatorSesi_tokenHash_key" ON "AfiliatorSesi"("tokenHash");
ALTER TABLE "AfiliatorSesi" ADD CONSTRAINT "AfiliatorSesi_afiliatorId_fkey" FOREIGN KEY ("afiliatorId") REFERENCES "Afiliator"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "AfiliasiProduk" (
    "produkKey" TEXT NOT NULL,
    "diskon" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AfiliasiProduk_pkey" PRIMARY KEY ("produkKey")
);

CREATE TABLE "AfiliasiPesanan" (
    "id" TEXT NOT NULL,
    "afiliatorId" TEXT NOT NULL,
    "kode" TEXT NOT NULL,
    "invoice" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "telepon" TEXT NOT NULL,
    "subtotal" INTEGER NOT NULL,
    "untung" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "items" JSONB NOT NULL,
    "dibayarAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AfiliasiPesanan_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AfiliasiPesanan_kode_key" ON "AfiliasiPesanan"("kode");
CREATE INDEX "AfiliasiPesanan_afiliatorId_idx" ON "AfiliasiPesanan"("afiliatorId");
ALTER TABLE "AfiliasiPesanan" ADD CONSTRAINT "AfiliasiPesanan_afiliatorId_fkey" FOREIGN KEY ("afiliatorId") REFERENCES "Afiliator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

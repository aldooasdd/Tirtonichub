INSERT INTO "Role" ("id", "code", "name") VALUES ('role_payroll', 'PAYROLL', 'Payroll') ON CONFLICT ("code") DO NOTHING;


-- CreateTable
CREATE TABLE "GajiProfil" (
    "userId" TEXT NOT NULL,
    "gajiPokok" INTEGER NOT NULL DEFAULT 0,
    "tunjangan" JSONB NOT NULL DEFAULT '[]',
    "ptkp" TEXT NOT NULL DEFAULT 'TK/0',
    "npwp" TEXT,
    "bpjsKes" BOOLEAN NOT NULL DEFAULT true,
    "bpjsTk" BOOLEAN NOT NULL DEFAULT true,
    "bank" TEXT,
    "noRek" TEXT,
    "atasNama" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GajiProfil_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "GajiPeriode" (
    "id" TEXT NOT NULL,
    "bulan" TEXT NOT NULL,
    "jenis" TEXT NOT NULL DEFAULT 'GAJI',
    "mulai" DATE NOT NULL,
    "sampai" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GajiPeriode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GajiSlip" (
    "id" TEXT NOT NULL,
    "periodeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "rincian" JSONB NOT NULL,
    "neto" INTEGER NOT NULL,
    "kirimAt" TIMESTAMP(3),

    CONSTRAINT "GajiSlip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Kasbon" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tanggal" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "jumlah" INTEGER NOT NULL,
    "cicilan" INTEGER NOT NULL,
    "sisa" INTEGER NOT NULL,
    "ket" TEXT,
    "oleh" TEXT,

    CONSTRAINT "Kasbon_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GajiPeriode_bulan_jenis_key" ON "GajiPeriode"("bulan", "jenis");

-- CreateIndex
CREATE UNIQUE INDEX "GajiSlip_periodeId_userId_key" ON "GajiSlip"("periodeId", "userId");

-- CreateIndex
CREATE INDEX "Kasbon_userId_idx" ON "Kasbon"("userId");

-- AddForeignKey
ALTER TABLE "GajiProfil" ADD CONSTRAINT "GajiProfil_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GajiSlip" ADD CONSTRAINT "GajiSlip_periodeId_fkey" FOREIGN KEY ("periodeId") REFERENCES "GajiPeriode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GajiSlip" ADD CONSTRAINT "GajiSlip_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Kasbon" ADD CONSTRAINT "Kasbon_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


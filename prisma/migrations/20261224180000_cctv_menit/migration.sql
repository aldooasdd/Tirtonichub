-- CreateTable
CREATE TABLE "CctvMenit" (
    "kamera" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "maks" INTEGER NOT NULL,
    "rata" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "CctvMenit_pkey" PRIMARY KEY ("kamera","at")
);

-- CreateIndex
CREATE INDEX "CctvMenit_at_idx" ON "CctvMenit"("at");

-- CreateTable
CREATE TABLE "CctvKejadian" (
    "id" TEXT NOT NULL,
    "cabang" TEXT NOT NULL,
    "kamera" TEXT NOT NULL,
    "mulai" TIMESTAMP(3) NOT NULL,
    "detik" INTEGER NOT NULL,
    "duduk" BOOLEAN NOT NULL DEFAULT false,
    "fotoKeys" TEXT[],
    "status" TEXT,
    "dicekOleh" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CctvKejadian_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CctvKejadian_mulai_idx" ON "CctvKejadian"("mulai");

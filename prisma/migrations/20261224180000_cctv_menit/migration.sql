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

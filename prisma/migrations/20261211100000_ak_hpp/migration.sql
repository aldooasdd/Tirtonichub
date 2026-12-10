-- CreateTable
CREATE TABLE "AkHpp" (
    "sku" TEXT NOT NULL,
    "nama" TEXT,
    "qty" DECIMAL(20,4) NOT NULL,
    "nilai" DECIMAL(20,2) NOT NULL,
    "per" TEXT NOT NULL,

    CONSTRAINT "AkHpp_pkey" PRIMARY KEY ("sku")
);


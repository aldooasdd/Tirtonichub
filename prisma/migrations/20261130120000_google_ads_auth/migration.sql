CREATE TABLE "GoogleAdsAuth" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "refreshToken" TEXT NOT NULL,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "GoogleAdsAuth_pkey" PRIMARY KEY ("id")
);

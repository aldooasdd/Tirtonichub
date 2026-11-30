CREATE TABLE "PackingCek" (
    "id" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "orderSn" TEXT NOT NULL,
    "userId" TEXT,
    "items" JSONB NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PackingCek_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PackingCek_platform_orderSn_key" ON "PackingCek"("platform", "orderSn");

-- CreateTable
CREATE TABLE "MpChatPesan" (
    "id" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "convId" TEXT NOT NULL,
    "buyer" TEXT,
    "mine" BOOLEAN NOT NULL,
    "system" BOOLEAN NOT NULL DEFAULT false,
    "at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MpChatPesan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MpChatPesan_platform_at_idx" ON "MpChatPesan"("platform", "at");

-- CreateIndex
CREATE INDEX "MpChatPesan_convId_at_idx" ON "MpChatPesan"("convId", "at");

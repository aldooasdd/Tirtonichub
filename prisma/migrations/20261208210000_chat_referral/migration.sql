CREATE TABLE "ChatReferral" (
    "id" TEXT NOT NULL,
    "threadId" TEXT,
    "wabaId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "adId" TEXT,
    "ctwaClid" TEXT,
    "headline" TEXT,
    "sourceUrl" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChatReferral_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ChatReferral_threadId_at_idx" ON "ChatReferral"("threadId", "at");
CREATE INDEX "ChatReferral_phone_at_idx" ON "ChatReferral"("phone", "at");

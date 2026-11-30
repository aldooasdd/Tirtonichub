CREATE TABLE "InboxNote" (
    "key" TEXT NOT NULL,
    "teks" TEXT NOT NULL,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "InboxNote_pkey" PRIMARY KEY ("key")
);

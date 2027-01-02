-- Tirtonic Caption Generator: riwayat draf caption (TIRTONIC_CAPTION_SPEC.md)
CREATE TABLE "CaptionDraft" (
    "id" TEXT NOT NULL,
    "taskId" TEXT,
    "userId" TEXT,
    "auto" BOOLEAN NOT NULL DEFAULT false,
    "input" JSONB NOT NULL,
    "contentType" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "caption" TEXT NOT NULL,
    "warnings" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "chars" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ok',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CaptionDraft_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CaptionDraft_taskId_createdAt_idx" ON "CaptionDraft"("taskId", "createdAt");
CREATE INDEX "CaptionDraft_createdAt_idx" ON "CaptionDraft"("createdAt");

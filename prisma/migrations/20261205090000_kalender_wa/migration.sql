ALTER TABLE "CalendarEvent" ADD COLUMN "notifyRoles" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "CalendarEvent" ADD COLUMN "remindedAt" TIMESTAMP(3);

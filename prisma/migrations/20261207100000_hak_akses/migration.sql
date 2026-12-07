-- Hak akses peran (brief 7 Des 2026): timpa matriks per peran & per orang.
CREATE TABLE "AksesPeran" (
  "id" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "menuKey" TEXT NOT NULL,
  "level" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AksesPeran_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AksesPeran_role_menuKey_key" ON "AksesPeran"("role", "menuKey");

CREATE TABLE "AksesUser" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "menuKey" TEXT NOT NULL,
  "level" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AksesUser_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AksesUser_userId_menuKey_key" ON "AksesUser"("userId", "menuKey");

-- Role Tirtonic Channel dihapus: pemegangnya jadi Order Specialist.
INSERT INTO "UserRole" ("userId", "roleId", "assignedAt")
SELECT ur."userId", os."id", CURRENT_TIMESTAMP
FROM "UserRole" ur
JOIN "Role" ch ON ch."id" = ur."roleId" AND ch."code" = 'CHANNEL'
CROSS JOIN "Role" os
WHERE os."code" = 'ORDER_SPECIALIST'
ON CONFLICT DO NOTHING;
DELETE FROM "UserRole" WHERE "roleId" IN (SELECT "id" FROM "Role" WHERE "code" = 'CHANNEL');
UPDATE "Session" SET "activeRoleCode" = NULL WHERE "activeRoleCode" = 'CHANNEL';

-- Inbox khusus Zaki (Tirtonic Studio).
INSERT INTO "AksesUser" ("id", "userId", "menuKey", "level")
SELECT 'zaki-inbox-' || u."id", u."id", 'inbox', 'manage'
FROM "User" u
WHERE (u."fullName" ILIKE 'zaki%' OR u."nickname" ILIKE 'zaki%')
  AND EXISTS (SELECT 1 FROM "UserRole" ur JOIN "Role" r ON r."id" = ur."roleId" WHERE ur."userId" = u."id" AND r."code" = 'MEDIA')
ON CONFLICT DO NOTHING;

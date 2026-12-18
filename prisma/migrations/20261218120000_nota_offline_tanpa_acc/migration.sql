-- Nota offline lama yang masih menunggu ACC (cabang/Finance) → langsung disetujui (18 Des 2026: penjualan offline tanpa ACC).
-- Report salah-input yang masih terbuka tetap terbuka (dibenarkan Kepala Cabang di Report Salah-Input).
UPDATE "SalesReport"
SET "branchApprovedAt" = COALESCE("branchApprovedAt", "createdAt"),
    "branchApprovedById" = COALESCE("branchApprovedById", "createdById"),
    "approvedAt" = COALESCE("branchApprovedAt", "createdAt"),
    "approvedById" = COALESCE("branchApprovedById", "createdById")
WHERE "channel" = 'offline' AND "approvedAt" IS NULL;

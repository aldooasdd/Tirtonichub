import { z } from "zod";
import { ROLE_CODES } from "./roles";

function allowedDomains(): string[] {
  return (process.env.ALLOWED_EMAIL_DOMAINS ?? "")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
}

export function isAllowedEmail(email: string): boolean {
  const domains = allowedDomains();
  if (domains.length === 0) return true; // dev: tanpa pembatas
  const at = email.toLowerCase().split("@")[1];
  return !!at && domains.includes(at);
}

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Email tidak valid")
  .refine(isAllowedEmail, "Domain email tidak diizinkan");

export const passwordSchema = z.string().min(6, "Password minimal 6 karakter").max(100);

const e164 = z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "Nomor WA harus format +62…");

export const roleCodeSchema = z.enum(ROLE_CODES).refine((r): boolean => r !== "CHANNEL", "Role Tirtonic Channel sudah dihapus.");

export const employeeSchema = z.object({
  fullName: z.string().trim().min(2, "Nama minimal 2 karakter"),
  email: emailSchema,
  waNumber: e164,
  branchId: z.string().trim().min(1).nullable().optional(),
  joinedAt: z.coerce.date().nullable().optional(),
  scheduleId: z.string().trim().min(1).nullable().optional(),
  roleCodes: z.array(roleCodeSchema).min(1, "Minimal 1 role"),
});

export const branchSchema = z.object({
  name: z.string().trim().min(2, "Nama cabang minimal 2 karakter"),
  address: z.string().trim().optional().nullable(),
  latitude: z.coerce.number().optional().nullable(),
  longitude: z.coerce.number().optional().nullable(),
});

export const profileSelfSchema = z.object({
  nickname: z.string().trim().max(50).optional().nullable(),
  bio: z.string().trim().max(280).optional().nullable(),
  // "" = kosongkan; "YYYY-MM-DD" = set tanggal lahir.
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable()
    .or(z.literal("")),
  themePref: z.enum(["light", "dark", "system"]).optional(),
});

// Pakai z.input (bentuk yang dikirim client sebelum coerce) untuk tipe argumen action.
const timeHHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Jam format HH:MM");

export const scheduleSchema = z.object({
  name: z.string().trim().min(2, "Nama jadwal minimal 2 karakter"),
  workDays: z.array(z.number().int().min(1).max(7)).min(1, "Pilih minimal 1 hari kerja"),
  startTime: timeHHMM,
  endTime: timeHHMM,
  lateToleranceMin: z.coerce.number().int().min(0).max(240),
});

export const holidaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal format YYYY-MM-DD"),
  name: z.string().trim().min(2, "Nama libur minimal 2 karakter"),
});

export const requestSchema = z.object({
  type: z.enum(["LEAVE", "PERMIT", "SICK", "ATTENDANCE_CORRECTION", "SHIFT_SWAP"]),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().min(3, "Alasan wajib diisi"),
  attachmentKey: z.string().trim().optional().nullable(),
  // untuk koreksi absen: { checkInAt?, checkOutAt?, status? }
  payload: z.record(z.string(), z.unknown()).optional().nullable(),
});

export type EmployeeInput = z.input<typeof employeeSchema>;
export type BranchInput = z.input<typeof branchSchema>;
export type ScheduleInput = z.input<typeof scheduleSchema>;
export type HolidayInput = z.input<typeof holidaySchema>;
export type RequestInput = z.input<typeof requestSchema>;

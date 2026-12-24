/** Aturan "Login sebagai" (impersonasi): null = boleh, selain itu alasan ditolak. Dicek di server. */
export function tolakLoginSebagai(
  aktor: { id: string; activeRole: string; sedangMenyamar: boolean },
  target: { id: string; isActive: boolean; roles: string[] } | null,
): string | null {
  if (aktor.activeRole !== "BOSS" && aktor.activeRole !== "ADMIN") return "Hanya Boss/Admin.";
  if (aktor.sedangMenyamar) return "Kembali ke akun sendiri dulu.";
  if (!target) return "Karyawan tidak ditemukan.";
  if (target.id === aktor.id) return "Tidak bisa masuk ke akun sendiri.";
  if (!target.isActive) return "Akun karyawan nonaktif.";
  if (aktor.activeRole === "ADMIN" && target.roles.includes("BOSS")) return "Admin tidak boleh masuk ke akun Boss.";
  return null;
}

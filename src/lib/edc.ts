import { BANK_EDC } from "@/lib/rekening";

/** Pengaturan mesin EDC per cabang (AkSetting "edc:<branchId>", JSON array). Belum tersambung ke mesin. */
export type Edc = { bank: string; alias: string; koneksi: "LAN" | "Bluetooth" | "USB"; ip: string; manual: boolean; metode: string[] };

export const KONEKSI_EDC = ["LAN", "Bluetooth", "USB"] as const;
/** Metode kasir yang bisa dihubungkan ke EDC bank ini. */
export const metodeEdc = (bank: string) => [`Debit ${bank}`, `Kredit ${bank}`, "QRIS"];

const IPV4 = /^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

/** Rapikan & validasi daftar EDC. Kembalikan pesan error atau daftar bersih. */
export function cekEdc(list: Edc[]): { error: string } | { list: Edc[] } {
  if (!Array.isArray(list) || list.length > 10) return { error: "Daftar EDC tidak valid." };
  const out: Edc[] = [];
  for (const [i, e] of list.entries()) {
    const no = `EDC ${i + 1}`;
    if (!BANK_EDC.includes(e?.bank)) return { error: `${no}: pilih tipe EDC.` };
    if (!KONEKSI_EDC.includes(e.koneksi)) return { error: `${no}: pilih jenis koneksi.` };
    const ip = String(e.ip ?? "").trim();
    if (e.koneksi === "LAN" && !IPV4.test(ip)) return { error: `${no}: alamat IP tidak valid (contoh 192.168.1.20).` };
    const boleh = metodeEdc(e.bank);
    out.push({
      bank: e.bank,
      alias: String(e.alias ?? "").trim().slice(0, 40) || `EDC ${e.bank}`,
      koneksi: e.koneksi,
      ip: e.koneksi === "LAN" ? ip : "",
      manual: e.manual !== false,
      metode: (Array.isArray(e.metode) ? e.metode : []).filter((m) => boleh.includes(m)),
    });
  }
  return { list: out };
}

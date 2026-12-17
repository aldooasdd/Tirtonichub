import { readFileSync } from "node:fs";

// ID build Next (berganti tiap deploy). Halaman lama yang memanggil server action setelah deploy ditolak
// ("Failed to find Server Action") → kasir membandingkan versi & memuat ulang sendiri saat sedang kosong.
let id: string | null = null;
export const versiBuild = () => (id ??= (() => { try { return readFileSync(".next/BUILD_ID", "utf8").trim(); } catch { return "dev"; } })());

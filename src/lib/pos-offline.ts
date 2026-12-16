// Kasir offline: transaksi disimpan di perangkat (localStorage) saat server tidak bisa dihubungi,
// lalu dikirim ulang otomatis. clientId sama dengan percobaan online → server tidak membuat nota dobel.
const KEY = "pos:antrian";

export type Antrian<T> = { clientId: string; notaNo: string; input: T; error?: string };

export function antrian<T>(): Antrian<T>[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Antrian<T>[];
  } catch {
    return [];
  }
}
export function simpanAntrian<T>(list: Antrian<T>[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
  window.dispatchEvent(new Event("pos-antrian"));
}

/** Nomor nota offline: <JOG>-OFF<kode perangkat>-0001 (kode perangkat acak 2 huruf, tetap per perangkat). */
export function nomorOffline(branchName: string) {
  const prefix = (branchName.trim().split(/\s+/).pop() ?? "POS").slice(0, 3).toUpperCase();
  let dev = localStorage.getItem("pos:perangkat");
  if (!dev) {
    dev = Array.from({ length: 2 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");
    localStorage.setItem("pos:perangkat", dev);
  }
  const n = Number(localStorage.getItem("pos:nomor-off") ?? "0") + 1;
  localStorage.setItem("pos:nomor-off", String(n));
  return `${prefix}-OFF${dev}-${String(n % 10000).padStart(4, "0")}`;
}

export const NOTA_OFFLINE = /^[A-Z]{3}-OFF[A-Z0-9]{2}-\d{4}$/;

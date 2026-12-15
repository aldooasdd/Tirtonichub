const menit = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
/** Jam WIB sekarang di dalam jam jaga bot? (bisa lewat tengah malam, mis. 21:00–09:00) */
export function jamBot(now: Date, mulai: string, selesai: string) {
  const m = ((now.getUTCHours() + 7) % 24) * 60 + now.getUTCMinutes();
  const a = menit(mulai), b = menit(selesai);
  return a <= b ? m >= a && m < b : m >= a || m < b;
}

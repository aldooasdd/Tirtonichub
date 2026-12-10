// Hitungan murni Rekap Order Specialist (bulanan).

export type Msg = { thread: string; masuk: boolean; at: number; otomatis?: boolean };

/** Waktu balas: tiap pesan pelanggan pertama yang menunggu → balasan manusia berikutnya di thread yang sama.
 *  Balasan otomatis/robot tidak dihitung sebagai balasan. Selisih > 24 jam diabaikan (chat terlantar/esok hari dihitung terpisah). */
export function waktuBalas(msgs: Msg[]): { rata: number | null; median: number | null; n: number; tidakDibalas: number } {
  const per = new Map<string, Msg[]>();
  for (const m of msgs) per.set(m.thread, [...(per.get(m.thread) ?? []), m]);
  const selisih: number[] = [];
  let tidakDibalas = 0;
  for (const list of per.values()) {
    list.sort((a, b) => a.at - b.at);
    let tunggu: number | null = null;
    for (const m of list) {
      if (m.masuk) tunggu ??= m.at;
      else if (!m.otomatis && tunggu !== null) {
        const d = m.at - tunggu;
        if (d <= 86_400_000) selisih.push(d);
        else tidakDibalas++;
        tunggu = null;
      }
    }
    if (tunggu !== null) tidakDibalas++;
  }
  if (!selisih.length) return { rata: null, median: null, n: 0, tidakDibalas };
  const s = [...selisih].sort((a, b) => a - b);
  return { rata: Math.round(s.reduce((a, b) => a + b, 0) / s.length), median: s[Math.floor(s.length / 2)], n: s.length, tidakDibalas };
}

/** "2026-12" → awal & akhir bulan WIB (Date UTC). */
export function rentangBulan(bulan: string): { dari: Date; sampai: Date } {
  const [y, m] = bulan.split("-").map(Number);
  return { dari: new Date(Date.UTC(y, m - 1, 1) - 7 * 3600_000), sampai: new Date(Date.UTC(y, m, 1) - 7 * 3600_000) };
}

/** Durasi ms → "3 mnt", "1 jam 20 mnt". */
export function durasi(ms: number | null): string {
  if (ms === null) return "-";
  const mnt = Math.round(ms / 60_000);
  if (mnt < 1) return "< 1 mnt";
  if (mnt < 60) return `${mnt} mnt`;
  return `${Math.floor(mnt / 60)} jam${mnt % 60 ? ` ${mnt % 60} mnt` : ""}`;
}

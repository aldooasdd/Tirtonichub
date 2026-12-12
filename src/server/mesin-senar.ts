// Counter mesin senar: foto saat buka kasir → n8n (OpenAI vision) baca angka (profil mesin) → staf konfirmasi → rekap harian per cabang
// vs transaksi stringing tirtonic.com. Tarikan ulang > 30% / minus → WA Ridho (sekali per cabang per hari).
import { prisma } from "@/server/db";
import { dateKeyWIB } from "@/server/attendance/logic";
import { putObject, makeKey } from "@/server/storage";
import { sendGowa } from "@/server/wa";
import { webStringingHarian, type WebStringingCabang } from "@/server/marketplace/website";
import { rekap, selisihCounter, type ProfilMesin, type Rekap } from "@/lib/mesin-senar";

const HARI = 86_400_000;
export const tglKey = (d: Date) => d.toISOString().slice(0, 10);
export const profilDari = (a: { profil: unknown }): ProfilMesin => {
  const p = (a.profil ?? {}) as Partial<ProfilMesin>;
  return { digit: p.digit && p.digit > 0 ? p.digit : 8, petunjuk: p.petunjuk ?? "" };
};

/** Mesin senar aktif di cabang. */
export const mesinCabang = (branchId: string) =>
  prisma.aset.findMany({ where: { jenis: "MESIN_SENAR", branchId, status: { in: ["AKTIF", "SERVIS"] } }, orderBy: { kode: "asc" } });

/** Simpan foto + baca angka counter via n8n (workflow bRkYhh7i0G7ts8MK). Gagal baca → nilaiAi null (staf isi manual). */
export async function bacaFoto(buf: Buffer, mime: string, profil: ProfilMesin): Promise<{ key: string; nilaiAi: number | null }> {
  const key = makeKey("counter-mesin", mime.includes("png") ? "png" : "jpg");
  await putObject(key, buf, mime);
  // Baca angka lewat n8n (OpenAI vision), pola sama dengan OCR nota (server/n8n-nota.ts).
  const url = process.env.N8N_COUNTER_OCR_WEBHOOK_URL || "https://n8n.tirtonic.com/webhook/tirtonic-counter-mesin";
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-webhook-secret": process.env.N8N_NOTA_OCR_SECRET ?? "" },
      body: JSON.stringify({ imageBase64: buf.toString("base64"), mimeType: mime, digit: profil.digit, petunjuk: profil.petunjuk }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const n = ((await r.json()) as { nilai?: unknown }).nilai;
    return { key, nilaiAi: typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 10 ** profil.digit ? n : null };
  } catch (e) {
    console.error("[mesin-senar] baca", e instanceof Error ? e.message : e);
    return { key, nilaiAi: null };
  }
}

/** Rekap satu tanggal (YYYY-MM-DD) semua cabang yang punya bacaan counter. */
export async function rekapTanggal(tanggal: string, web?: WebStringingCabang[]) {
  const d = new Date(`${tanggal}T00:00:00Z`), besok = new Date(d.getTime() + HARI);
  const [awal, akhir, branches, pindah] = await Promise.all([
    prisma.counterMesin.findMany({ where: { tanggal: d } }),
    prisma.counterMesin.findMany({ where: { tanggal: besok } }),
    prisma.branch.findMany({ select: { id: true, name: true } }),
    prisma.asetPindah.findMany({ where: { at: { gte: new Date(d.getTime() - 7 * 3_600_000), lt: new Date(besok.getTime() + 17 * 3_600_000) } }, orderBy: { at: "asc" } }),
  ]);
  const aset = new Map((await prisma.aset.findMany({ where: { id: { in: [...new Set(awal.map((a) => a.asetId))] } } })).map((a) => [a.id, a]));
  const trx = web ?? (await webStringingHarian(tanggal).catch(() => []));
  const out: { branchId: string; cabang: string; mesin: { kode: string; nama: string; awal: number; akhir: number | null }[]; counterAwal: number; counterAkhir: number | null; rekap: Rekap }[] = [];
  for (const b of branches) {
    const baris = awal.filter((a) => a.branchId === b.id);
    if (!baris.length) continue;
    let total = 0, lengkap = true;
    const mesin = baris.map((a) => {
      const m = aset.get(a.asetId);
      // Akhir = bacaan besok di cabang yang sama; mesin dipindah hari itu → counter saat dicabut.
      const cabut = pindah.find((p) => p.asetId === a.asetId && p.dariBranchId === b.id && p.counterCabut != null);
      const ak = cabut?.counterCabut ?? akhir.find((x) => x.asetId === a.asetId && x.branchId === b.id)?.nilai ?? null;
      if (ak == null) lengkap = false;
      else total += selisihCounter(a.nilai, ak, m ? profilDari(m).digit : 8);
      return { kode: m?.kode ?? "?", nama: m?.nama ?? "?", awal: a.nilai, akhir: ak };
    });
    // ponytail: cabang dicocokkan per nama (SfBranch tirtonic.com vs Branch hub); tambah kolom slug kalau nama beda.
    const t = trx.find((x) => x.cabang.toLowerCase().includes(b.name.toLowerCase()) || b.name.toLowerCase().includes(x.cabang.toLowerCase())) ?? { raket: 0, tarikanStandar: 0, tanpaData: 0 };
    const sum = (k: "awal" | "akhir") => (mesin.every((m) => m[k] != null) ? mesin.reduce((n, m) => n + (m[k] ?? 0), 0) : null);
    out.push({ branchId: b.id, cabang: b.name, mesin, counterAwal: sum("awal")!, counterAkhir: sum("akhir"), rekap: rekap(lengkap ? total : null, t) });
  }
  return out;
}

async function kunci(key: string) {
  try {
    await prisma.pushLog.create({ data: { key } });
    return true;
  } catch {
    return false;
  }
}

/** Setelah bacaan hari ini lengkap untuk satu cabang: rekap kemarin; perlu dicek → WA Ridho. */
export async function cekKemarin(branchId: string, hariIni: Date) {
  const mesin = await mesinCabang(branchId);
  const sudah = await prisma.counterMesin.count({ where: { branchId, tanggal: hariIni, asetId: { in: mesin.map((m) => m.id) } } });
  if (sudah < mesin.length) return;
  const kemarin = tglKey(new Date(hariIni.getTime() - HARI));
  const r = (await rekapTanggal(kemarin)).find((x) => x.branchId === branchId);
  if (!r || r.rekap.status !== "PERLU_CEK" || !(await kunci(`mesin-senar:${branchId}:${kemarin}`))) return;
  const email = process.env.MESIN_SENAR_WA_EMAIL || "ridho@tirtonichub.com";
  const u = await prisma.user.findUnique({ where: { email }, select: { waNumber: true } });
  if (!u) return console.error("[mesin-senar] penerima WA tidak ditemukan", email);
  const x = r.rekap;
  const app = (process.env.APP_URL || "https://tirtonichub.com").replace(/\/$/, "");
  await sendGowa(u.waNumber, [
    `⚠️ Counter mesin senar ${r.cabang} ${kemarin} perlu dicek`,
    `Tarikan mesin: ${x.tarikanMesin} · standar: ${x.tarikanStandar} (${x.raket} raket${x.tanpaData ? `, ${x.tanpaData} tanpa pattern/knot` : ""})`,
    `Selisih: ${x.selisih}${x.persen != null ? ` (${Math.round(x.persen * 1000) / 10}%)` : ""} · estimasi dari mesin: ${x.estimasiRaket ?? "-"} raket`,
    `${app}/admin/aset?tab=rekap`,
  ].join("\n"));
}

/** Mesin cabang yang belum difoto hari ini (wajib sebelum buka kasir). */
export async function counterBelum(branchId: string) {
  const tanggal = dateKeyWIB(new Date());
  const [mesin, sudah] = await Promise.all([mesinCabang(branchId), prisma.counterMesin.findMany({ where: { branchId, tanggal }, select: { asetId: true } })]);
  const ada = new Set(sudah.map((s) => s.asetId));
  return mesin.filter((m) => !ada.has(m.id)).map((m) => ({ id: m.id, kode: m.kode, nama: m.nama, petunjuk: profilDari(m).petunjuk }));
}

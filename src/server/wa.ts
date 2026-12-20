/** Kirim WA via webhook n8n (sama seperti tirtonic.com: {event:"pesan", phone, message}).
 *  Env N8N_WA_WEBHOOK_URL belum diset → diam (aksi utama tetap jalan). */
export async function sendWa(phone: string, message: string): Promise<boolean> {
  const url = process.env.N8N_WA_WEBHOOK_URL;
  if (!url || !phone) return false;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event: "pesan", phone, message }),
      signal: AbortSignal.timeout(15000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Nomor WA → JID gowa: 08xx/+62/62 → "62xxxx@s.whatsapp.net". */
export function toJid(phone: string): string {
  let d = (phone || "").replace(/\D/g, "");
  if (d.startsWith("0")) d = "62" + d.slice(1);
  else if (!d.startsWith("62")) d = "62" + d;
  return `${d}@s.whatsapp.net`;
}

/** Kirim WA via GOWA (go-whatsapp-web-multidevice) di PC server. Terpisah dari n8n/tirtonic.com.
 *  Env GOWA_URL (base, mis. http://localhost:3000) + GOWA_BASIC_AUTH ("user:pass"). Belum diset → diam. */
export type GowaConf = { base?: string; auth?: string };
const gowaAuth = (auth?: string): Record<string, string> => (auth ? { authorization: `Basic ${Buffer.from(auth).toString("base64")}` } : {});

export async function sendGowa(phone: string, message: string, conf?: GowaConf): Promise<boolean> {
  const base = conf ? conf.base : process.env.GOWA_URL;
  const auth = conf ? conf.auth : process.env.GOWA_BASIC_AUTH;
  if (!base || !phone) return false;
  try {
    const res = await fetch(`${base.replace(/\/$/, "")}/send/message`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...gowaAuth(auth),
      },
      body: JSON.stringify({ phone: toJid(phone), message }),
      signal: AbortSignal.timeout(15000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Nomor WA yang sedang tersambung di GOWA (GET /app/devices). null = tidak bisa dihubungi / belum login. */
export async function gowaSender(conf: GowaConf): Promise<{ ok: boolean; number: string; error?: string }> {
  if (!conf.base) return { ok: false, number: "", error: "alamat GOWA belum diisi" };
  try {
    const res = await fetch(`${conf.base.replace(/\/$/, "")}/app/devices`, { headers: gowaAuth(conf.auth), signal: AbortSignal.timeout(8000) });
    if (res.status === 401) return { ok: false, number: "", error: "kata sandi GOWA salah" };
    if (!res.ok) return { ok: false, number: "", error: "GOWA menjawab " + res.status };
    const j = (await res.json().catch(() => null)) as { results?: { device?: string }[] } | null;
    const dev = j?.results?.find((d) => d?.device)?.device ?? "";
    const number = dev.split(/[:@]/)[0].replace(/\D/g, "");
    return number ? { ok: true, number } : { ok: false, number: "", error: "WA belum login di GOWA (scan QR dulu)" };
  } catch {
    return { ok: false, number: "", error: "GOWA tidak bisa dihubungi" };
  }
}

// --- GOWA ke grup / kirim file (label marketplace). to = JID grup "…@g.us" atau nomor. ---
const gowaBase = () => process.env.GOWA_URL?.replace(/\/$/, "");
const tujuan = (to: string) => (to.includes("@") ? to : toJid(to));

/** id pesan dari jawaban GOWA (untuk mencocokkan reply di grup); "ok" bila GOWA tidak mengirim id. null = gagal. */
async function idPesan(res: Response | null): Promise<string | null> {
  if (!res?.ok) return null;
  const j = (await res.json().catch(() => null)) as { results?: { message_id?: string; id?: string } } | null;
  return j?.results?.message_id ?? j?.results?.id ?? "ok";
}

/** replyTo = id pesan yang dikutip (balasan). mentions = nomor yang di-tag (teks juga memuat "@62…"). */
export async function gowaText(to: string, message: string, replyTo?: string, mentions?: string[]): Promise<string | null> {
  const base = gowaBase();
  if (!base) return null;
  const res = await fetch(`${base}/send/message`, {
    method: "POST",
    headers: { "content-type": "application/json", ...gowaAuth(process.env.GOWA_BASIC_AUTH) },
    body: JSON.stringify({ phone: tujuan(to), message, ...(replyTo ? { reply_message_id: replyTo } : {}), ...(mentions?.length ? { mentions } : {}) }),
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  return idPesan(res);
}

/** conf = akun GOWA lain (mis. Customer Care dari GOWA_INBOX); kosong = GOWA_URL (WA Tirtonichub). */
export async function gowaFile(to: string, caption: string, data: ArrayBuffer, name: string, type = "application/pdf", conf?: GowaConf): Promise<string | null> {
  const base = conf ? conf.base?.replace(/\/$/, "") : gowaBase();
  if (!base) return null;
  const auth = gowaAuth(conf ? conf.auth : process.env.GOWA_BASIC_AUTH);
  const kirim = () => {
    const fd = new FormData();
    fd.set("phone", tujuan(to));
    fd.set("caption", caption);
    fd.set("file", new Blob([data], { type }), name);
    return fetch(`${base}/send/file`, { method: "POST", headers: auth, body: fd, signal: AbortSignal.timeout(60000) }).catch(() => null);
  };
  const res = await kirim();
  const id = await idPesan(res);
  if (id) return id;
  // sesi GOWA putus ("not connect … reconnect") → sambung ulang sekali lalu kirim lagi
  console.error("[gowa] kirim file gagal", base, res?.status ?? "tanpa respons", res ? (await res.text().catch(() => "")).slice(0, 200) : "");
  await fetch(`${base}/app/reconnect`, { headers: auth, signal: AbortSignal.timeout(20000) }).catch(() => null);
  await new Promise((r) => setTimeout(r, 4000));
  return idPesan(await kirim());
}

/** JID grup WA dari nama (tidak peka huruf besar). null = tidak ketemu / GOWA mati. */
export async function cariGrup(nama: string): Promise<string | null> {
  const base = gowaBase();
  if (!base) return null;
  const res = await fetch(`${base}/user/my/groups`, { headers: gowaAuth(process.env.GOWA_BASIC_AUTH), signal: AbortSignal.timeout(15000) }).catch(() => null);
  const j = (await res?.json().catch(() => null)) as { results?: { data?: { JID?: string; Name?: string }[] } } | null;
  const n = nama.toLowerCase();
  const gs = j?.results?.data ?? [];
  return (gs.find((g) => g.Name?.toLowerCase() === n) ?? gs.find((g) => g.Name?.toLowerCase().includes(n)))?.JID ?? null;
}

/** Kirim 1 foto (URL) ke grup/nomor lewat GOWA /send/image. URL relatif ("/…") = file tirtonic.com. */
export async function gowaImage(to: string, caption: string, url: string): Promise<string | null> {
  const base = gowaBase();
  if (!base || !url) return null;
  const src = url.startsWith("/") ? (process.env.TIRTONIC_WEB_URL || "https://www.tirtonic.com").replace(/\/$/, "") + url : url;
  const img = await fetch(src, { signal: AbortSignal.timeout(20000) }).catch(() => null);
  if (!img?.ok) return null;
  const fd = new FormData();
  fd.set("phone", tujuan(to));
  fd.set("caption", caption);
  fd.set("image", new Blob([await img.arrayBuffer()], { type: img.headers.get("content-type") || "image/jpeg" }), "produk.jpg");
  const res = await fetch(`${base}/send/image`, { method: "POST", headers: gowaAuth(process.env.GOWA_BASIC_AUTH), body: fd, signal: AbortSignal.timeout(60000) }).catch(() => null);
  return idPesan(res);
}

/** Foto produk pesanan ke grup (bantu orang packing): 1 foto per produk, caption "2x Nama". Foto sama dilewati, maks 10.
 *  ref = pesanan → id foto dicatat ("grupfoto:<id>:<platform>:<sn>:<nama>"): reply nama cabang ke foto = produk itu disiapkan cabang lain. */
export async function kirimFotoBarang(to: string, items: { name?: string | null; qty?: number | null; image?: string | null }[], ref?: { platform: string; orderSn: string }) {
  const sudah = new Set<string>();
  for (const i of items) {
    if (!i.image || sudah.has(i.image) || sudah.size >= 10) continue;
    sudah.add(i.image);
    const id = await gowaImage(to, `${i.qty ?? 1}x ${i.name ?? "-"}`, i.image).catch(() => null);
    if (ref && id && id !== "ok") await (await import("@/server/db")).prisma.pushLog.create({ data: { key: `grupfoto:${id}:${ref.platform}:${ref.orderSn}:${i.name ?? "-"}` } }).catch(() => null);
  }
}

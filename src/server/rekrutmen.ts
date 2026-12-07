import "server-only";

export * from "@/lib/rekrutmen";

// Pelamar dari tirtonic.com/career. Data tetap di DB website (form publik harus jalan walau PC hub mati);
// HR baca & ubah lewat /api/hub/pelamar (kunci POINTS_API_SECRET, sama dengan integrasi website lain).

const base = () => (process.env.TIRTONIC_WEB_URL || "https://www.tirtonic.com").replace(/\/$/, "");

export const webPelamar = <T,>(init: { query?: Record<string, string>; body?: unknown } = {}) => webHub<T>("pelamar", init);
export const webLowongan = <T,>(init: { body?: unknown } = {}) => webHub<T>("lowongan", init);

async function webHub<T>(path: string, init: { query?: Record<string, string>; body?: unknown }): Promise<T> {
  const res = await fetch(`${base()}/api/hub/${path}${init.query ? `?${new URLSearchParams(init.query)}` : ""}`, {
    method: init.body ? "POST" : "GET",
    headers: { "x-hub-secret": process.env.POINTS_API_SECRET ?? "", ...(init.body ? { "content-type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(`Tirtonic.com: ${j.error ?? res.status}`);
  return j;
}


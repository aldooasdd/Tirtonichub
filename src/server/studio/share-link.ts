// Tautan publik folder File Studio ("Siapa saja yang punya link", 29 Nov 2026).
// share.link = true → server memberi share.tok acak (144-bit) yang dipakai di /s/{tok}; link dimatikan → tok dibuang.
import { randomBytes } from "node:crypto";

type Share = { all?: boolean; codes?: string[]; link?: boolean; tok?: string } | undefined;

export const TOK_RE = /^[A-Za-z0-9_-]{24}$/;
export const newTok = () => randomBytes(18).toString("base64url");

/** share setelah ditulis: tok lama dipertahankan selama link menyala, kiriman tok dari klien selalu diabaikan. */
export function nextShareTok(before: unknown, after: unknown): Share {
  if (after === undefined || after === null || typeof after !== "object" || Array.isArray(after)) return after as Share;
  const a = { ...(after as Record<string, unknown>) } as NonNullable<Share>;
  const oldTok = before && typeof before === "object" ? (before as { tok?: unknown }).tok : undefined;
  delete a.tok;
  if (a.link === true) a.tok = typeof oldTok === "string" && TOK_RE.test(oldTok) ? oldTok : newTok();
  else delete a.link;
  return a;
}

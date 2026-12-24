/** Ceklis crosscheck foto packing: { [photoKey]: { by, at } }. */
export type Cek = Record<string, { by: string; at: string }>;

export function tandaiCek(cek: Cek | null, key: string, checked: boolean, by: string, at: Date): Cek {
  const next = { ...(cek ?? {}) };
  if (checked) next[key] = { by, at: at.toISOString() };
  else delete next[key];
  return next;
}

/** Jumlah foto yang sudah dicek (abaikan key yang tak ada di foto). */
export const jumlahCek = (cek: Cek | null, keys: string[]) => keys.filter((k) => cek?.[k]).length;

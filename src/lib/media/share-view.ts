// Tampilan folder lewat tautan publik (/s/{tok}): pohon folder dibatasi ke folder yang dibagikan dan isinya.
export type FolderDoc = { custom?: boolean; name?: string; parent?: string; share?: { link?: boolean; tok?: string } };

/** Induk folder: letak yang disimpan; folder barang tanpa letak ada di kategori barangnya. */
export function parentOf(k: string, F: Map<string, FolderDoc>, itemCat: Map<string, string>): string {
  const p = F.get(k)?.parent;
  if (p) return p;
  return itemCat.has(k) ? "cat:" + itemCat.get(k) : "";
}

/** true bila `k` = `root` atau berada di dalamnya. */
export function insideRoot(k: string, root: string, F: Map<string, FolderDoc>, itemCat: Map<string, string>): boolean {
  for (let x = k, n = 0; x && n < 60; x = parentOf(x, F, itemCat), n++) if (x === root) return true;
  return false;
}

/** Jalur dari root ke k (termasuk keduanya). */
export function pathFrom(root: string, k: string, F: Map<string, FolderDoc>, itemCat: Map<string, string>): string[] {
  const out: string[] = [];
  for (let x = k, n = 0; x && n < 60; x = parentOf(x, F, itemCat), n++) {
    out.unshift(x);
    if (x === root) return out;
  }
  return [root];
}

/** Subfolder langsung dari k (folder buatan sendiri + folder barang). */
export function childrenOf(k: string, F: Map<string, FolderDoc>, itemCat: Map<string, string>): string[] {
  const out = new Set<string>();
  for (const [id, d] of F) if (d.parent === k && (d.custom === true || itemCat.has(id))) out.add(id);
  if (k.startsWith("cat:")) for (const [id, c] of itemCat) if ("cat:" + c === k && !F.get(id)?.parent) out.add(id);
  return [...out];
}

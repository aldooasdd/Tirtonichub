import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/server/db";
import { TOK_RE } from "@/server/studio/share-link";
import { CATLBL, TYPES } from "@/lib/media/schedule";
import { childrenOf, insideRoot, pathFrom, type FolderDoc } from "@/lib/media/share-view";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Folder dibagikan — Tirtonic Studio", robots: { index: false, follow: false } };

const fmtSize = (n: number) => (n >= 1e9 ? (n / 1e9).toFixed(1) + " GB" : n >= 1e6 ? (n / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1e3)) + " KB");
const fileUrl = (key: string, name?: string) => "/api/file?key=" + encodeURIComponent(key) + (name ? "&name=" + encodeURIComponent(name) : "");

function Gone() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-4 text-center">
      <div className="space-y-2">
        <h1 className="text-[20px] font-semibold">Tautan tidak tersedia</h1>
        <p className="text-14 text-muted-foreground">Tautan ini sudah dimatikan pemiliknya atau tidak benar. Minta tautan baru ke tim Tirtonic.</p>
      </div>
    </main>
  );
}

/** Halaman publik (tanpa login): isi folder File Studio yang dibagikan dengan "Siapa saja yang punya link". Hanya melihat & mengunduh. */
export default async function SharedFolder({ params, searchParams }: { params: Promise<{ tok: string }>; searchParams: Promise<{ f?: string }> }) {
  const { tok } = await params;
  const { f } = await searchParams;
  if (!TOK_RE.test(tok)) return <Gone />;
  const rootRow = await prisma.studioDoc.findFirst({ where: { coll: "folders", data: { path: ["share", "tok"], equals: tok } }, select: { path: true, data: true } });
  const rd = rootRow?.data as FolderDoc | undefined;
  if (!rootRow || rd?.share?.link !== true) return <Gone />;
  const root = rootRow.path.slice("folders/".length);

  const folders = await prisma.studioDoc.findMany({ where: { coll: "folders" }, select: { path: true, data: true } });
  const items = await prisma.mediaItem.findMany({ select: { id: true, name: true, color: true, cat: true } });
  const F = new Map(folders.map((r) => [r.path.slice("folders/".length), (r.data ?? {}) as FolderDoc]));
  const itemCat = new Map(items.map((i) => [i.id, i.cat || "lainnya"]));
  const itemOf = new Map(items.map((i) => [i.id, i]));
  const node = typeof f === "string" && f && insideRoot(f, root, F, itemCat) ? f : root;
  const label = (k: string) => {
    if (k.startsWith("cat:")) return CATLBL[k.slice(4)] ?? k.slice(4);
    const it = itemOf.get(k);
    if (it) return it.name + (it.color ? " · " + it.color : "");
    return F.get(k)?.name || "Folder";
  };
  if (!node.startsWith("cat:") && !itemOf.has(node) && F.get(node)?.custom !== true) return <Gone />;

  const subs = childrenOf(node, F, itemCat).sort((a, b) => label(a).localeCompare(label(b), "id"));
  const files = node.startsWith("cat:")
    ? []
    : await prisma.mediaAsset.findMany({
        where: itemOf.has(node) ? { itemId: node, folderId: null } : { folderId: node },
        select: { id: true, name: true, key: true, mime: true, size: true, section: true },
        orderBy: [{ section: "asc" }, { name: "asc" }],
      });
  const groups = new Map<string, typeof files>();
  for (const a of files) {
    const g = itemOf.has(node) ? a.section || "" : "";
    groups.set(g, [...(groups.get(g) ?? []), a]);
  }
  const crumbs = pathFrom(root, node, F, itemCat);
  const href = (k: string) => (k === root ? `/s/${tok}` : `/s/${tok}?f=${encodeURIComponent(k)}`);

  return (
    <main className="mx-auto min-h-dvh max-w-6xl px-4 py-6 text-14">
      <header className="mb-5 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.png" alt="" className="size-9 rounded-lg" />
        <div className="min-w-0">
          <p className="text-12 text-muted-foreground">Tirtonic Studio · folder dibagikan</p>
          <h1 className="text-[20px] font-semibold [overflow-wrap:anywhere]">{label(node)}</h1>
        </div>
      </header>
      {crumbs.length > 1 && (
        <nav className="mb-4 flex flex-wrap items-center gap-1 text-[13px] text-muted-foreground" aria-label="Letak folder">
          {crumbs.map((k, i) => (
            <span key={k} className="flex items-center gap-1">
              {i > 0 && <span aria-hidden>›</span>}
              {i < crumbs.length - 1 ? <Link className="hover:text-foreground hover:underline" href={href(k)}>{label(k)}</Link> : <span className="text-foreground">{label(k)}</span>}
            </span>
          ))}
        </nav>
      )}
      {subs.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-[13px] font-semibold text-muted-foreground">Folder · {subs.length}</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {subs.map((k) => (
              <Link key={k} href={href(k)} className="flex min-w-0 items-center gap-2 rounded-lg border bg-card px-3 py-2.5 hover:bg-muted">
                <span aria-hidden>📁</span>
                <span className="truncate">{label(k)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {[...groups].map(([g, L]) => (
        <section key={g} className="mb-6">
          <h2 className="mb-2 text-[13px] font-semibold text-muted-foreground">{(itemOf.has(node) ? (g ? TYPES[g]?.label ?? g : "Lainnya") : "File")} · {L.length}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {L.map((a) => (
              <figure key={a.id} className="flex min-w-0 flex-col overflow-hidden rounded-lg border bg-card">
                <a href={fileUrl(a.key)} target="_blank" rel="noopener" className="block aspect-[4/5] bg-muted">
                  {a.mime.startsWith("image/") && !/heic|heif/i.test(a.mime) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={fileUrl(a.key)} alt={a.name} loading="lazy" className="size-full object-cover" />
                  ) : a.mime.startsWith("video/") ? (
                    <video src={fileUrl(a.key) + "#t=0.1"} preload="metadata" muted playsInline className="size-full object-cover" />
                  ) : (
                    <span className="grid size-full place-items-center text-[28px]" aria-hidden>📄</span>
                  )}
                </a>
                <figcaption className="flex items-center gap-2 p-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{a.name}</span>
                    <span className="text-[11px] text-muted-foreground">{fmtSize(a.size)}</span>
                  </span>
                  <a href={fileUrl(a.key, a.name)} className="shrink-0 rounded-md border px-2 py-1 text-12 hover:bg-muted" download>Unduh</a>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      ))}
      {!subs.length && !files.length && <p className="py-10 text-center text-muted-foreground">Folder ini masih kosong.</p>}
    </main>
  );
}

import { revalidatePath } from "next/cache";
import { requireMenu } from "@/server/auth/akses";
import { cekKatalog, katalogLog } from "@/server/meta-capi";

const num = (n: number | null) => (n == null ? "-" : new Intl.NumberFormat("id-ID").format(n));
const waktu = (iso: string) => new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

async function cekSekarang() {
  "use server";
  await requireMenu("iklan", "view");
  await cekKatalog();
  revalidatePath("/channel/iklan");
}

/** Kartu "Katalog Meta": isi feed tirtonic.com/feed/meta.csv + produk & error di katalog Meta (dicatat 03.30 WIB). */
export async function KatalogMetaCard() {
  const [l] = await katalogLog();
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-14 font-medium">Katalog Meta</p>
          <p className="text-12 text-muted-foreground">Feed tirtonic.com/feed/meta.csv · {l ? `sinkron terakhir ${waktu(l.at)} WIB` : "belum pernah dicek"}</p>
        </div>
        <form action={cekSekarang}>
          <button className="h-8 rounded-md border px-3 text-13 hover:bg-muted">Cek sekarang</button>
        </form>
      </div>
      {l && (
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Item di feed", num(l.feedItem)],
            ["Produk di feed", num(l.feedProduk)],
            ["Produk di katalog", num(l.katalog)],
            ["Error", num(l.error)],
          ].map(([k, v]) => (
            <div key={k}>
              <p className="text-12 text-muted-foreground">{k}</p>
              <p className="text-18 font-medium tabular-nums">{v}</p>
            </div>
          ))}
        </div>
      )}
      {l?.pesan && <p className="mt-2 text-12 text-destructive">{l.pesan}</p>}
    </div>
  );
}

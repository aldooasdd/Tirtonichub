"use client";

import { useMemo, useState, useTransition } from "react";
import { Download, ShoppingBag, X } from "lucide-react";
import { buatPesananAfiliasi } from "@/server/actions/afiliasi";
import type { ProdukAfiliasi, VarianAfiliasi } from "@/server/afiliasi";
import { SubmitButton } from "@/components/ui/submit-button";

const rp = (n: number) => "Rp" + n.toLocaleString("id-ID");
const file = (key: string, name?: string) => `/api/file?key=${encodeURIComponent(key)}${name ? `&name=${encodeURIComponent(name)}` : ""}`;
type Baris = VarianAfiliasi & { nama: string; qty: number; hargaJual: number };

/** Katalog affiliator: foto ril (unduh), harga, dan buat link pembayaran untuk pelanggan. */
export function Katalog({ produk }: { produk: ProdukAfiliasi[] }) {
  const [q, setQ] = useState("");
  const [keranjang, setKeranjang] = useState<Baris[]>([]);
  const [buka, setBuka] = useState(false);
  const daftar = useMemo(() => {
    const k = q.trim().toLowerCase();
    return k ? produk.filter((p) => `${p.nama} ${p.merek ?? ""}`.toLowerCase().includes(k)) : produk;
  }, [q, produk]);

  // Unduh semua foto ril 1 produk (klik link satu per satu; browser bisa minta izin "unduh banyak file").
  const unduhSemua = (p: ProdukAfiliasi) =>
    p.foto.forEach((k, i) => setTimeout(() => { const a = document.createElement("a"); a.href = file(k, `${p.nama}-${i + 1}.jpg`); a.click(); }, i * 400));

  const tambah = (p: ProdukAfiliasi, v: VarianAfiliasi) => {
    setKeranjang((c) => (c.some((x) => x.productId === v.productId && x.variantId === v.variantId) ? c : [...c, { ...v, nama: p.nama, qty: 1, hargaJual: v.hargaWeb }]));
    setBuka(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <input className="h-10 flex-1 rounded-md border px-3 text-14" placeholder="Cari produk / merek…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" onClick={() => setBuka(true)} className="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-3 text-14 font-semibold text-primary-foreground">
          <ShoppingBag className="size-4" /> Pesanan ({keranjang.length})
        </button>
      </div>
      {!daftar.length && <p className="text-14 text-muted-foreground">Belum ada produk.</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {daftar.map((p) => (
          <div key={p.key} className="space-y-3 rounded-lg border p-3">
            <div className="flex gap-3">
              {p.gambar ? <img src={p.gambar} alt="" className="size-20 shrink-0 rounded-md object-cover" /> : <div className="size-20 shrink-0 rounded-md bg-muted" />}
              <div className="min-w-0 flex-1">
                <p className="font-semibold leading-tight">{p.nama}</p>
                {p.merek && <p className="text-12 text-muted-foreground">{p.merek}</p>}
                {p.diskon > 0 && <p className="mt-1 inline-block rounded bg-success/15 px-1.5 text-12 font-semibold">Diskon affiliator {p.diskon}%</p>}
              </div>
              {p.foto.length > 0 && (
                <button type="button" onClick={() => unduhSemua(p)} title="Unduh semua foto produk" className="inline-flex h-8 shrink-0 items-center gap-1 self-start rounded-md border px-2 text-12 font-semibold">
                  <Download className="size-4" /> Foto ({p.foto.length})
                </button>
              )}
            </div>
            {p.foto.length > 0 && (
              <div className="flex gap-2 overflow-x-auto">
                {p.foto.map((k, i) => (
                  <a key={k} href={file(k, `${p.nama}-${i + 1}.jpg`)} className="relative shrink-0" title="Unduh foto">
                    <img src={file(k)} alt="" className="size-16 rounded object-cover" />
                    <Download className="absolute bottom-1 right-1 size-4 rounded bg-black/60 p-0.5 text-white" />
                  </a>
                ))}
              </div>
            )}
            <div className="divide-y rounded-md border text-14">
              {p.varian.length === 0 && <p className="p-2 text-12 text-muted-foreground">Belum tersedia di tirtonic.com.</p>}
              {p.varian.map((v) => (
                <div key={`${v.productId}:${v.variantId}`} className="flex items-center gap-2 p-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{v.label ?? "Standar"}</p>
                    <p className="text-12 text-muted-foreground">
                      Harga web {rp(v.hargaWeb)} · <b className="text-foreground">Harga kamu {rp(v.hargaAfiliator)}</b> · stok {v.stok}
                    </p>
                  </div>
                  <button type="button" disabled={v.stok < 1} onClick={() => tambah(p, v)} className="h-8 rounded-md border px-2 text-12 font-semibold disabled:opacity-40">
                    + Pesan
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      {buka && <Panel keranjang={keranjang} setKeranjang={setKeranjang} onClose={() => setBuka(false)} />}
    </div>
  );
}

function Panel({ keranjang, setKeranjang, onClose }: { keranjang: Baris[]; setKeranjang: React.Dispatch<React.SetStateAction<Baris[]>>; onClose: () => void }) {
  const [nama, setNama] = useState("");
  const [telepon, setTelepon] = useState("");
  const [catatan, setCatatan] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string; url?: string } | null>(null);
  const [pending, start] = useTransition();
  const ubah = (i: number, d: Partial<Baris>) => setKeranjang((k) => k.map((x, n) => (n === i ? { ...x, ...d } : x)));
  const subtotal = keranjang.reduce((s, x) => s + x.hargaJual * x.qty, 0);
  const untung = keranjang.reduce((s, x) => s + (x.hargaJual - x.hargaAfiliator) * x.qty, 0);
  const salah = keranjang.some((x) => x.hargaJual < x.hargaAfiliator || x.qty < 1);

  const kirim = () =>
    start(async () => {
      const r = await buatPesananAfiliasi({ nama, telepon, catatan, items: keranjang.map((x) => ({ productId: x.productId, variantId: x.variantId, qty: x.qty, hargaJual: x.hargaJual })) });
      setMsg({ ok: r.ok, text: r.message, url: r.url });
      if (r.ok) setKeranjang([]);
    });

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div className="flex h-full w-full max-w-md flex-col gap-3 overflow-y-auto bg-background p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-16 font-semibold">Buat pesanan pelanggan</h2>
          <button type="button" onClick={onClose}><X className="size-5" /></button>
        </div>
        {msg?.url && (
          <div className="space-y-2 rounded-md border border-success p-3 text-14">
            <p>{msg.text}</p>
            <p className="break-all font-mono text-12">{msg.url}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => navigator.clipboard.writeText(msg.url!)} className="h-8 rounded-md border px-3 text-12 font-semibold">Salin link</button>
              <a href={`https://wa.me/?text=${encodeURIComponent(`Silakan lengkapi alamat & bayar pesanan di sini: ${msg.url}`)}`} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center rounded-md border px-3 text-12 font-semibold">Kirim via WA</a>
            </div>
          </div>
        )}
        {!keranjang.length && !msg?.url && <p className="text-14 text-muted-foreground">Belum ada barang. Klik “+ Pesan” di produk.</p>}
        {keranjang.map((x, i) => (
          <div key={`${x.productId}:${x.variantId}`} className="space-y-2 rounded-md border p-3 text-14">
            <div className="flex justify-between gap-2">
              <p className="font-semibold">{x.nama}{x.label ? ` · ${x.label}` : ""}</p>
              <button type="button" onClick={() => setKeranjang((k) => k.filter((_, n) => n !== i))}><X className="size-4" /></button>
            </div>
            <p className="text-12 text-muted-foreground">Harga kamu {rp(x.hargaAfiliator)} · harga web {rp(x.hargaWeb)}</p>
            <div className="flex gap-2">
              <label className="w-20 text-12">Jumlah<input type="number" min={1} max={Math.min(99, x.stok)} className="mt-1 h-9 w-full rounded-md border px-2" value={x.qty} onChange={(e) => ubah(i, { qty: Math.floor(Number(e.target.value) || 0) })} /></label>
              <label className="flex-1 text-12">Harga jual / pcs<input type="number" min={x.hargaAfiliator} className="mt-1 h-9 w-full rounded-md border px-2" value={x.hargaJual} onChange={(e) => ubah(i, { hargaJual: Math.round(Number(e.target.value) || 0) })} /></label>
            </div>
            {x.hargaJual < x.hargaAfiliator && <p className="text-12 text-destructive">Minimal {rp(x.hargaAfiliator)}.</p>}
          </div>
        ))}
        {keranjang.length > 0 && (
          <>
            <input className="h-10 rounded-md border px-3 text-14" placeholder="Nama pelanggan" value={nama} onChange={(e) => setNama(e.target.value)} />
            <input className="h-10 rounded-md border px-3 text-14" inputMode="tel" placeholder="Nomor HP pelanggan" value={telepon} onChange={(e) => setTelepon(e.target.value)} />
            <textarea className="h-16 rounded-md border px-3 py-2 text-14" placeholder="Catatan (opsional)" value={catatan} onChange={(e) => setCatatan(e.target.value)} />
            <div className="rounded-md bg-muted p-3 text-14">
              <p>Total pelanggan <b>{rp(subtotal)}</b> <span className="text-12 text-muted-foreground">(+ ongkir)</span></p>
              <p>Keuntungan kamu <b className="text-success">{rp(untung)}</b></p>
            </div>
            {msg && !msg.ok && <p className="text-14 text-destructive">{msg.text}</p>}
            <SubmitButton polos loading={!!pending} type="button" disabled={pending || salah || !nama.trim() || !telepon.trim()} onClick={kirim} className="h-11 rounded-md bg-primary font-semibold text-primary-foreground disabled:opacity-50">
              {"Buat link pembayaran"}
            </SubmitButton>
          </>
        )}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState, useTransition } from "react";
import { ShoppingBag, X } from "lucide-react";
import { useKelola } from "@/components/layout/active-role-context";
import { buatPesananChat, cariProdukWeb, infoPesananChat, type ProdukWeb } from "@/server/actions/inbox";
import { SubmitButton } from "@/components/ui/submit-button";

const rp = (n: number) => "Rp" + n.toLocaleString("id-ID");
type Baris = ProdukWeb & { qty: number; catatanSenar: string };
type Info = NonNullable<Awaited<ReturnType<typeof infoPesananChat>>>;

/** Inbox → Buat Pesanan: pilih produk web, kirim link tirtonic.com/o/{kode} ke chat ini. Tanpa diskon. */
export function BuatPesanan({ threadId }: { threadId: string }) {
  const kelola = useKelola("inbox");
  const [buka, setBuka] = useState(false);
  if (!kelola) return null;
  return (
    <>
      <button type="button" onClick={() => setBuka(true)} className="inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-12 font-semibold hover:bg-muted">
        <ShoppingBag className="size-3.5" /> Buat Pesanan
      </button>
      {buka && <Panel threadId={threadId} onClose={() => setBuka(false)} />}
    </>
  );
}

function Panel({ threadId, onClose }: { threadId: string; onClose: () => void }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [nama, setNama] = useState("");
  const [telepon, setTelepon] = useState("");
  const [catatan, setCatatan] = useState("");
  const [q, setQ] = useState("");
  const [hasil, setHasil] = useState<ProdukWeb[]>([]);
  const [keranjang, setKeranjang] = useState<Baris[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; url?: string } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    infoPesananChat(threadId).then((i) => {
      if (!i) return;
      setInfo(i);
      setNama(i.nama);
      setTelepon(i.telepon);
    });
  }, [threadId]);
  useEffect(() => {
    const t = setTimeout(() => (q.trim().length >= 2 ? cariProdukWeb(q).then(setHasil) : setHasil([])), 300);
    return () => clearTimeout(t);
  }, [q]);

  const tambah = (p: ProdukWeb) =>
    setKeranjang((k) => (k.some((x) => x.productId === p.productId && x.variantId === p.variantId) ? k : [...k, { ...p, qty: 1, catatanSenar: "" }]));
  const ubah = (i: number, d: Partial<Baris>) => setKeranjang((k) => k.map((x, n) => (n === i ? { ...x, ...d } : x)));
  const subtotal = keranjang.reduce((s, x) => s + x.harga * x.qty, 0);

  const kirim = () =>
    start(async () => {
      const r = await buatPesananChat({ threadId, nama, telepon, catatan, items: keranjang.map((x) => ({ productId: x.productId, variantId: x.variantId, qty: x.qty, catatanSenar: x.catatanSenar })) });
      setMsg({ ok: r.ok, text: r.message ?? "", url: r.url });
      if (r.ok) setKeranjang([]);
    });

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div className="flex h-full w-full max-w-md flex-col bg-background" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="font-semibold">Buat Pesanan</p>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-md p-1 hover:bg-muted"><X className="size-4" /></button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-14">
          <div className="grid grid-cols-2 gap-2">
            <input value={nama} onChange={(e) => setNama(e.target.value)} placeholder="Nama pelanggan" className="h-10 rounded-md border bg-background px-3" />
            <input value={telepon} onChange={(e) => setTelepon(e.target.value)} placeholder="No. HP" inputMode="tel" className="h-10 rounded-md border bg-background px-3" />
          </div>
          {info && info.riwayat.length > 0 && (
            <div className="rounded-md bg-muted/50 p-2 text-12">
              <p className="mb-1 font-semibold">Riwayat pesanan nomor ini</p>
              {info.riwayat.map((o) => (
                <p key={o.platform + o.orderSn} className="text-muted-foreground">
                  {new Date(o.orderedAt).toLocaleDateString("id-ID")} · {o.platform === "WEBSITE" ? "Web" : o.platform} · {o.orderSn} · {rp(o.total)} · {o.status}
                </p>
              ))}
            </div>
          )}

          <div className="relative">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari produk web (nama / SKU)" className="h-10 w-full rounded-md border bg-background px-3" />
            {hasil.length > 0 && (
              <ul className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-md border bg-background shadow-lg">
                {hasil.map((p) => (
                  <li key={p.productId + (p.variantId ?? "")}>
                    <button type="button" disabled={p.stok <= 0} onClick={() => { tambah(p); setQ(""); }} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-12 hover:bg-muted disabled:opacity-40">
                      <span>{p.nama}{p.varian ? ` · ${p.varian}` : ""}</span>
                      <span className="shrink-0 text-muted-foreground">{rp(p.harga)} · stok {p.stok}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {keranjang.map((x, i) => (
            <div key={x.productId + (x.variantId ?? "")} className="space-y-2 rounded-md border p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{x.nama}</p>
                  <p className="text-12 text-muted-foreground">{x.varian ?? "—"} · {rp(x.harga)} · stok web {x.stok}</p>
                </div>
                <button type="button" onClick={() => setKeranjang((k) => k.filter((_, n) => n !== i))} aria-label="Hapus" className="rounded-md p-1 hover:bg-muted"><X className="size-4" /></button>
              </div>
              <div className="flex gap-2">
                <input type="number" min={1} max={x.stok} value={x.qty} onChange={(e) => ubah(i, { qty: Math.max(1, Math.min(x.stok, Number(e.target.value) || 1)) })} className="h-9 w-20 rounded-md border bg-background px-2" aria-label="Jumlah" />
                <input value={x.catatanSenar} onChange={(e) => ubah(i, { catatanSenar: e.target.value })} placeholder="Senar & tension (opsional)" className="h-9 min-w-0 flex-1 rounded-md border bg-background px-2" />
              </div>
            </div>
          ))}

          <textarea value={catatan} onChange={(e) => setCatatan(e.target.value)} rows={2} placeholder="Catatan pesanan (opsional)" className="w-full rounded-md border bg-background px-3 py-2" />
          {msg && (
            <div className={`rounded-md p-2 text-12 ${msg.ok ? "bg-success/10" : "bg-destructive/10 text-destructive"}`}>
              <p>{msg.text}</p>
              {msg.url && <button type="button" onClick={() => navigator.clipboard.writeText(msg.url!)} className="mt-1 font-semibold underline">Salin link {msg.url}</button>}
            </div>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 border-t p-4">
          <p className="text-14">Subtotal <b>{rp(subtotal)}</b><span className="block text-12 text-muted-foreground">Ongkir & kode unik dihitung di link</span></p>
          <SubmitButton polos loading={!!pending} type="button" disabled={pending || !keranjang.length || !nama.trim() || !telepon.trim()} onClick={kirim} className="h-10 rounded-md bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-40">
            {"Kirim Link"}
          </SubmitButton>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteSalesReport, tandaiDicek, updateSalesReport } from "@/server/actions/sales";
import { fmtInt, parseInt0 } from "@/lib/money-input";
import { RupiahInput } from "@/components/ui/rupiah-input";
import { SubmitButton } from "@/components/ui/submit-button";

const rupiah = (n: number) => `Rp ${new Intl.NumberFormat("id-ID").format(n)}`;

type EditItem = { name: string; qty: number; price: number; total: number; note: string | null };
type EditPay = { method: string; amount: number };
export type NotaEdit = {
  notaNo: string;
  soldAt: string;
  customer: string;
  salesman: string;
  employee: string;
  subtotal: number;
  total: number;
  grandTotal: number;
  items: EditItem[];
  payments: EditPay[];
};

export type NotaItem = { name: string; qty: number; jual: number; cash: number };
export type NotaRow = {
  id: string;
  dateKey: string; // YYYY-MM-DD (WIB) utk filter
  tgl: string; // tampilan
  customer: string;
  branch: string;
  saluran: string;
  grandTotal: number;
  photoKey: string;
  productPhotoKeys?: string[];
  metode?: string;
  dicek?: boolean;
  dicekInfo?: string;
  afterSales?: string; // catatan After Sales (retur/cancel/cashback)
  items: NotaItem[];
  edit: NotaEdit;
};

/** Kelompok metode bayar: teks metode di nota tidak seragam (QRIS BCA / Qris bca / tunai ...). */
const METODE: [string, RegExp][] = [
  ["Tunai", /tunai|cash/i],
  ["QRIS BCA", /qris.*bca/i],
  ["QRIS Mandiri", /qris.*mandiri/i],
  ["QRIS BRI", /qris.*bri/i],
  ["QRIS lain", /qris(?!.*(bca|mandiri|bri))/i],
  ["Debit", /debit/i],
  ["Transfer", /transfer|echannel/i],
  ["Kartu kredit", /\bcc\b|kredit|credit/i],
  ["Website", /web/i],
];

export function PenjualanTable({ notas, tgl, nota = "", readOnly = false, basePath = "/finance/penjualan" }: { notas: NotaRow[]; tgl: string; nota?: string; readOnly?: boolean; basePath?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [dicek, setDicek] = useState<Record<string, boolean>>(() => Object.fromEntries(notas.map((n) => [n.id, !!n.dicek])));
  const [sembunyiDicek, setSembunyiDicek] = useState(false);
  const [cabang, setCabang] = useState(""); // "" = semua
  const [metode, setMetode] = useState(""); // "" = semua
  const [saluran, setSaluran] = useState<"Offline" | "Online">("Offline"); // pisah rekap
  const [q, setQ] = useState(""); // cari: pelanggan/nota/salesman/item
  const [editId, setEditId] = useState<string | null>(null);

  function toggleDicek(id: string) {
    const v = !dicek[id];
    setDicek((d) => ({ ...d, [id]: v }));
    startTransition(async () => {
      const r = await tandaiDicek(id, v);
      if (!r.ok) { setDicek((d) => ({ ...d, [id]: !v })); alert(r.message ?? "Gagal."); }
    });
  }

  function hapus(id: string) {
    if (!confirm("Hapus nota ini? Tidak bisa dibatalkan.")) return;
    startTransition(async () => {
      const r = await deleteSalesReport(id);
      if (!r.ok) alert(r.message ?? "Gagal hapus.");
      router.refresh();
    });
  }

  // Offline: cabang toko saja (Jogja, Solo, Semarang) — Office/Online bukan cabang penjualan.
  const cabangOpts = useMemo(
    () => Array.from(new Set(notas.filter((n) => n.saluran === "Offline").map((n) => n.branch).filter((b) => b && b !== "-" && !/office|online/i.test(b)))).sort(),
    [notas],
  );

  const reMetode = saluran === "Offline" ? METODE.find(([k]) => k === metode)?.[1] : undefined; // filter metode hanya Offline
  const metodeOpts = METODE.filter(([, re]) => notas.some((n) => n.saluran === saluran && re.test(n.metode ?? "")));

  const needle = q.trim().toLowerCase();
  const match = (n: NotaRow) =>
    !needle ||
    [n.customer, n.branch, n.edit.notaNo, n.edit.salesman, ...n.items.map((it) => it.name)]
      .some((s) => (s ?? "").toLowerCase().includes(needle));
  const shown = notas.filter(
    // cari no nota (semua tanggal): tampilkan semua saluran/cabang
    (n) => (nota || (n.saluran === saluran && (saluran !== "Offline" || !cabang || n.branch === cabang) && (!reMetode || reMetode.test(n.metode ?? "")) && match(n))) && (!sembunyiDicek || !dicek[n.id]),
  );
  const total = shown.reduce((s, n) => s + n.grandTotal, 0);
  const sudah = shown.filter((n) => dicek[n.id]);
  const totalDicek = sudah.reduce((s, n) => s + n.grandTotal, 0);
  const hariNotas = notas.filter((n) => n.saluran === saluran).length;
  const jmlDicek = notas.filter((n) => n.saluran === saluran && dicek[n.id]).length;

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <h1 className="text-24 font-semibold">Rekap Penjualan</h1>
          <p className="text-14 text-muted-foreground">Offline dari nota Sales. Online diinput Admin (marketplace).</p>
        </div>
        <div className="flex shrink-0 gap-6 text-right">
        <div>
          <p className="text-14 font-semibold">{rupiah(totalDicek)} <span className="text-12 font-normal text-muted-foreground">· {sudah.length} nota</span></p>
          <p className="text-12 text-muted-foreground">Total sudah dicek</p>
        </div>
        <div>
          <p className="text-14 font-semibold">{rupiah(total)} <span className="text-12 font-normal text-muted-foreground">· {shown.length} nota</span></p>
          <p className="text-12 text-muted-foreground">{jmlDicek} dari {hariNotas} sudah dicek</p>
        </div>
        </div>
      </div>

      <div className="inline-flex rounded-lg border bg-card p-0.5 text-14">
        {(["Offline", "Online"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setSaluran(s)}
            className={`rounded-md px-3 py-1 font-medium ${saluran === s ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label className="text-12 text-muted-foreground">Tanggal</label>
          <input type="date" value={tgl} onChange={(e) => e.target.value && router.push(`${basePath}?tgl=${e.target.value}`)} className="rounded-md border bg-card px-2 py-1 text-14" />
        </div>
        {saluran === "Offline" && <div className="flex items-center gap-2">
          <label className="text-12 text-muted-foreground">Cabang</label>
          <select value={cabang} onChange={(e) => setCabang(e.target.value)} className="rounded-md border bg-card px-2 py-1 text-14">
            <option value="">Semua</option>
            {cabangOpts.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </div>}
        {saluran === "Offline" && <div className="flex items-center gap-2">
          <label className="text-12 text-muted-foreground">Metode bayar</label>
          <select value={metode} onChange={(e) => setMetode(e.target.value)} className="rounded-md border bg-card px-2 py-1 text-14">
            <option value="">Semua</option>
            {metodeOpts.map(([k]) => (
              <option key={k} value={k}>{k}</option>
            ))}
          </select>
        </div>}
        {/* Enter = cari no nota di semua tanggal */}
        <form onSubmit={(e) => { e.preventDefault(); if (q.trim().length >= 3) router.push(`${basePath}?tgl=${tgl}&nota=${encodeURIComponent(q.trim())}`); }} className="flex min-w-[14rem] flex-1">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari pelanggan / nota / salesman / item… (Enter = cari no nota semua tanggal)"
            className="w-full rounded-md border bg-card px-3 py-1 text-14"
          />
        </form>
        <label className="flex items-center gap-1.5 text-12 text-muted-foreground">
          <input type="checkbox" checked={sembunyiDicek} onChange={(e) => setSembunyiDicek(e.target.checked)} />
          Sembunyikan yang dicek ({jmlDicek})
        </label>
      </div>

      {nota && (
        <p className="flex items-center gap-3 rounded-md border bg-muted/40 px-3 py-2 text-13">
          Hasil cari no nota &quot;{nota}&quot; di semua tanggal ({notas.length})
          <button onClick={() => router.push(`${basePath}?tgl=${tgl}`)} className="text-primary hover:underline">Kembali ke tanggal {tgl}</button>
        </p>
      )}

      {shown.length === 0 ? (
        <p className="rounded-lg border bg-card py-12 text-center text-muted-foreground">Tidak ada penjualan.</p>
      ) : (
        <div className="space-y-3">
          {shown.map((n) => (
            <div key={n.id} className={`overflow-hidden rounded-lg border bg-card ${dicek[n.id] ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-3 border-b bg-muted/30 px-4 py-2.5">
                <label className={`flex shrink-0 items-center pt-0.5 ${readOnly ? "" : "cursor-pointer"}`} title={readOnly ? "Ditandai sudah dicek Finance" : "Tandai sudah dicek"}>
                  <input type="checkbox" checked={!!dicek[n.id]} disabled={pending || readOnly} onChange={() => !readOnly && toggleDicek(n.id)} className="size-4" />
                </label>
                <div className="min-w-0 flex-1">
                  <p className="font-medium truncate">{n.customer}</p>
                  <p className="text-12 text-muted-foreground">
                    {n.tgl} · {n.branch} · <span className="rounded-full bg-muted px-2 py-0.5 text-11">{n.saluran}</span>
                    {" · "}
                    {n.photoKey ? <a href={`/api/file?key=${encodeURIComponent(n.photoKey)}`} target="_blank" rel="noopener" className="text-primary">Lihat nota</a> : n.saluran === "Online" ? `Otomatis dari pesanan ${n.edit.notaNo}` : n.metode || "Kasir POS"}
                  </p>
                  {n.afterSales && <p className="text-12 font-medium text-amber-600">{n.afterSales}</p>}
                  {dicek[n.id] && <p className="text-11 text-success">✓ Dicek Finance{n.dicekInfo ? ` · ${n.dicekInfo}` : ""}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <p className="text-14 font-semibold">{rupiah(n.grandTotal)}</p>
                  {!readOnly && <button onClick={() => setEditId(n.id)} className="text-12 text-primary hover:underline">Edit</button>}
                  {!readOnly && <SubmitButton polos loading={!!pending}
                    onClick={() => hapus(n.id)}
                    disabled={pending}
                    className="text-12 text-red-500 hover:underline disabled:opacity-50"
                  >
                    Hapus
                  </SubmitButton>}
                </div>
              </div>
              {n.productPhotoKeys && n.productPhotoKeys.length > 0 && (
                <div className="flex flex-wrap gap-2 border-b px-4 py-2">
                  {n.productPhotoKeys.map((k) => (
                    <a key={k} href={`/api/file?key=${encodeURIComponent(k)}`} target="_blank" rel="noopener">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/api/file?key=${encodeURIComponent(k)}`} alt="Foto produk" className="h-14 w-14 rounded-md border object-cover" />
                    </a>
                  ))}
                </div>
              )}
              <table className="w-full text-14 border-collapse">
                <thead>
                  <tr className="border-b text-left text-12 text-muted-foreground">
                    <th className="px-4 py-1.5 font-medium">Nama Barang</th>
                    <th className="px-4 py-1.5 font-medium text-right">Kuantitas</th>
                    <th className="px-4 py-1.5 font-medium text-right">Penjualan</th>
                    <th className="px-4 py-1.5 font-medium text-right">Cash</th>
                  </tr>
                </thead>
                <tbody>
                  {n.items.map((it, i) => (
                    <tr key={i} className="border-b last:border-0">
                      <td className="px-4 py-1.5">{it.name}</td>
                      <td className="px-4 py-1.5 text-right tabular-nums">{it.qty}</td>
                      <td className="px-4 py-1.5 text-right tabular-nums font-medium">{rupiah(it.jual)}</td>
                      <td className="px-4 py-1.5 text-right tabular-nums text-muted-foreground">{it.cash ? rupiah(it.cash) : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {editId && (() => {
        const n = notas.find((x) => x.id === editId);
        return n ? <EditNotaModal id={n.id} init={n.edit} onClose={() => setEditId(null)} /> : null;
      })()}
    </div>
  );
}

export function EditNotaModal({
  id,
  init,
  onClose,
  saveFn = updateSalesReport,
  title = "Edit Nota",
}: {
  id: string;
  init: NotaEdit;
  onClose: () => void;
  saveFn?: (input: Parameters<typeof updateSalesReport>[0]) => Promise<{ ok: boolean; message?: string }>;
  title?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [d, setD] = useState<NotaEdit>(() => ({
    ...init,
    items: init.items.map((it) => ({ ...it })),
    payments: init.payments.map((p) => ({ ...p })),
  }));

  const setItem = (i: number, patch: Partial<EditItem>) =>
    setD((x) => ({ ...x, items: x.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) }));
  const setPay = (i: number, patch: Partial<EditPay>) =>
    setD((x) => ({ ...x, payments: x.payments.map((p, j) => (j === i ? { ...p, ...patch } : p)) }));

  async function save() {
    setBusy(true);
    const r = await saveFn({
      id,
      notaNo: d.notaNo,
      soldAt: d.soldAt || null,
      customer: d.customer,
      salesman: d.salesman,
      employee: d.employee,
      items: d.items,
      subtotal: d.subtotal,
      total: d.total,
      grandTotal: d.grandTotal,
      payments: d.payments,
    });
    setBusy(false);
    if (!r.ok) {
      setMsg(r.message ?? "Gagal simpan.");
      return;
    }
    onClose();
    router.refresh();
  }

  const inp = "w-full rounded-md border bg-card px-2 py-1 text-14";

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={onClose}>
      <div className="my-8 w-full max-w-2xl space-y-4 rounded-lg border bg-card p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-16 font-semibold">{title}</h2>
          <button onClick={onClose} className="text-14 text-muted-foreground">Tutup</button>
        </div>
        {msg && <p className="text-12 text-red-500">{msg}</p>}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1"><span className="text-12 text-muted-foreground">No. nota</span><input className={inp} value={d.notaNo} onChange={(e) => setD({ ...d, notaNo: e.target.value })} /></label>
          <label className="block space-y-1"><span className="text-12 text-muted-foreground">Waktu transaksi</span><input type="datetime-local" className={inp} value={d.soldAt} onChange={(e) => setD({ ...d, soldAt: e.target.value })} /></label>
          <label className="block space-y-1"><span className="text-12 text-muted-foreground">Pelanggan</span><input className={inp} value={d.customer} onChange={(e) => setD({ ...d, customer: e.target.value })} /></label>
          <label className="block space-y-1"><span className="text-12 text-muted-foreground">Salesman</span><input className={inp} value={d.salesman} onChange={(e) => setD({ ...d, salesman: e.target.value })} /></label>
          <label className="block space-y-1"><span className="text-12 text-muted-foreground">Karyawan</span><input className={inp} value={d.employee} onChange={(e) => setD({ ...d, employee: e.target.value })} /></label>
        </div>

        <div className="space-y-2">
          <p className="text-12 font-medium text-muted-foreground">Item</p>
          {d.items.map((it, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[1fr_60px_100px_100px_auto]">
              <input className={inp} placeholder="Nama" value={it.name} onChange={(e) => setItem(i, { name: e.target.value })} />
              <input className={inp} type="number" placeholder="Qty" value={it.qty} onChange={(e) => setItem(i, { qty: Number(e.target.value) })} />
              <RupiahInput plain className={inp} inputMode="numeric" placeholder="Harga" value={fmtInt(it.price)} onChange={(e) => setItem(i, { price: parseInt0(e.target.value) })} />
              <RupiahInput plain className={inp} inputMode="numeric" placeholder="Total" value={fmtInt(it.total)} onChange={(e) => setItem(i, { total: parseInt0(e.target.value) })} />
              <button className="text-12 text-red-500" onClick={() => setD({ ...d, items: d.items.filter((_, j) => j !== i) })}>Hapus</button>
            </div>
          ))}
          <button className="text-12 text-primary" onClick={() => setD({ ...d, items: [...d.items, { name: "", qty: 1, price: 0, total: 0, note: null }] })}>+ Item</button>
        </div>

        <div className="space-y-2">
          <p className="text-12 font-medium text-muted-foreground">Pembayaran</p>
          {d.payments.map((p, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[1fr_120px_auto]">
              <input className={inp} placeholder="Metode" value={p.method} onChange={(e) => setPay(i, { method: e.target.value })} />
              <RupiahInput plain className={inp} inputMode="numeric" placeholder="Jumlah" value={fmtInt(p.amount)} onChange={(e) => setPay(i, { amount: parseInt0(e.target.value) })} />
              <button className="text-12 text-red-500" onClick={() => setD({ ...d, payments: d.payments.filter((_, j) => j !== i) })}>Hapus</button>
            </div>
          ))}
          <button className="text-12 text-primary" onClick={() => setD({ ...d, payments: [...d.payments, { method: "", amount: 0 }] })}>+ Pembayaran</button>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block space-y-1"><span className="text-12 text-muted-foreground">Subtotal</span><RupiahInput plain className={inp} inputMode="numeric" value={fmtInt(d.subtotal)} onChange={(e) => setD({ ...d, subtotal: parseInt0(e.target.value) })} /></label>
          <label className="block space-y-1"><span className="text-12 text-muted-foreground">Total</span><RupiahInput plain className={inp} inputMode="numeric" value={fmtInt(d.total)} onChange={(e) => setD({ ...d, total: parseInt0(e.target.value) })} /></label>
          <label className="block space-y-1"><span className="text-12 text-muted-foreground">Grand total</span><RupiahInput plain className={inp} inputMode="numeric" value={fmtInt(d.grandTotal)} onChange={(e) => setD({ ...d, grandTotal: parseInt0(e.target.value) })} /></label>
        </div>

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-md border px-3 py-1.5 text-14">Batal</button>
          <SubmitButton polos loading={!!busy} onClick={save} disabled={busy} className="rounded-md bg-primary px-3 py-1.5 text-14 text-primary-foreground disabled:opacity-50">Simpan</SubmitButton>
        </div>
      </div>
    </div>
  );
}

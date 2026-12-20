"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import type { WebOrder, WebRefund } from "@/server/refund-web";
import { bukaRefund, tutupRefund, setujuiRefund, tolakRefund, selesaiRefund } from "@/server/actions/refund-web";
import { SubmitButton } from "@/components/ui/submit-button";

const rp = (n: number) => "Rp " + new Intl.NumberFormat("id-ID").format(n);
const tgl = (s: string | null) => (s ? new Date(s).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "–");
const STATUS: Record<string, string> = {
  DIBUKA: "Tombol aktif", DIAJUKAN: "Menunggu ACC", PROSES: "Diproses", GAGAL: "Gagal (Midtrans)", TRANSFER: "Menunggu transfer", SELESAI: "Selesai", DITOLAK: "Ditolak",
};

function Kartu({ r, children }: { r: WebRefund; children?: React.ReactNode }) {
  return (
    <div className="space-y-2 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium">{r.order.invoice} · {r.order.nama}</p>
          <p className="text-14 text-muted-foreground">+{r.order.telepon} · bayar {r.metode ?? "-"} · {tgl(r.order.paidAt)}</p>
        </div>
        <div className="text-right">
          <p className="text-18 font-semibold tabular-nums">{rp(r.jumlah)}</p>
          <span className={`rounded-full px-2 py-0.5 text-12 ${r.status === "SELESAI" ? "bg-green-100 font-medium text-green-700" : "bg-muted"}`}>{r.status === "SELESAI" ? "Sudah refund" : STATUS[r.status] ?? r.status}</span>
        </div>
      </div>
      {r.alasan && <p className="text-14"><span className="text-muted-foreground">Alasan:</span> {r.alasan}</p>}
      <p className="text-14">
        <span className="text-muted-foreground">Dana ke:</span>{" "}
        {r.otomatis ? <>otomatis lewat Midtrans ke {r.metode} pembeli</> : r.tujuanNama ? <b>{r.tujuanNama} {r.tujuanNomor} a.n. {r.tujuanPemilik}</b> : "belum diisi pembeli"}
      </p>
      {r.status === "DIBUKA" && <p className="text-12 text-muted-foreground">Dibuka {r.dibukaOleh ?? ""} · aktif sampai {tgl(r.bukaSampai)}</p>}
      {r.catatan && <p className={`text-14 ${r.status === "GAGAL" ? "text-destructive" : "text-muted-foreground"}`}>{r.catatan}</p>}
      {r.diputusOleh && <p className="text-12 text-muted-foreground">Diputus {r.diputusOleh} · {tgl(r.diputusAt)}</p>}
      {r.status === "SELESAI" && <p className="text-12 text-muted-foreground">Selesai {tgl(r.selesaiAt)}{r.buktiUrl && <> · <a href={r.buktiUrl} target="_blank" rel="noreferrer" className="underline">Lihat bukti transfer</a></>}</p>}
      {children}
    </div>
  );
}

export function RefundClient({ refunds, orders, q, bos, error, beranda = false }: { refunds: WebRefund[]; orders: (WebOrder & { refund: { status: string } | null })[]; q: string; bos: boolean; error: string | null; beranda?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [catatan, setCatatan] = useState<Record<string, string>>({});
  const run = (f: () => Promise<{ ok: boolean; message?: string }>, konfirmasi?: string) => {
    if (konfirmasi && !confirm(konfirmasi)) return;
    start(async () => {
      const r = await f();
      if (!r.ok) alert(r.message);
      router.refresh();
    });
  };
  const by = (...s: string[]) => refunds.filter((r) => s.includes(r.status));
  const acc = by("DIAJUKAN", "GAGAL", "PROSES");
  const transfer = by("TRANSFER");
  const aktif = by("DIBUKA");
  const riwayat = by("SELESAI", "DITOLAK");
  const note = (id: string, ph: string) => <Input value={catatan[id] ?? ""} onChange={(e) => setCatatan((c) => ({ ...c, [id]: e.target.value }))} placeholder={ph} className="sm:flex-1" />;

  const accList = acc.map((r) => (
    <Kartu key={r.id} r={r}>
      {bos && r.status !== "PROSES" ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          {note(r.id, "Alasan jika ditolak")}
          <SubmitButton loading={!!pending} variant="outline" disabled={pending} onClick={() => run(() => tolakRefund(r.id, catatan[r.id] ?? ""))}>Tolak</SubmitButton>
          <SubmitButton loading={!!pending} disabled={pending} onClick={() => run(() => setujuiRefund(r.id), r.otomatis ? `ACC refund ${rp(r.jumlah)}? Dana langsung dikembalikan lewat Midtrans dan tidak bisa dibatalkan.` : `ACC refund ${rp(r.jumlah)}? Setelah ini admin transfer manual ke ${r.tujuanNama} ${r.tujuanNomor}.`)}>
            {r.status === "GAGAL" ? "Coba lagi" : "ACC refund"}
          </SubmitButton>
        </div>
      ) : (
        !bos && <p className="text-12 text-muted-foreground">Menunggu ACC Direksi/Admin.</p>
      )}
    </Kartu>
  ));

  // Sudah di-ACC (refund manual): transfer ke tujuan pembeli, unggah bukti → selesai.
  const transferList = transfer.map((r) => (
    <Kartu key={r.id} r={r}>
      <form
        className="flex flex-col gap-2 sm:flex-row sm:items-center"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          if (!(fd.get("bukti") as File | null)?.size) return alert("Pilih file bukti transfer dulu.");
          run(() => selesaiRefund(fd), "Sudah transfer? Pesanan akan dibatalkan, stok & poin pembeli dikurangi kembali, dan pembeli dikirimi WA.");
        }}
      >
        <input type="hidden" name="id" value={r.id} />
        <label className="text-14 sm:flex-1">
          <span className="mb-1 block text-12 text-muted-foreground">Bukti transfer (foto/PDF, maks 4 MB)</span>
          <input name="bukti" type="file" accept="image/*,application/pdf" required className="block w-full text-14" />
        </label>
        <Input name="catatan" placeholder="Catatan (opsional)" className="sm:flex-1" />
        <SubmitButton loading={!!pending} type="submit" disabled={pending}>Sudah ditransfer</SubmitButton>
      </form>
    </Kartu>
  ));

  // Beranda Direksi: antrean ACC + transfer manual (tidak tampil kalau kosong).
  if (beranda)
    return acc.length || transfer.length ? (
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Refund perlu tindakan <span className="tabular-nums text-muted-foreground">{acc.length + transfer.length}</span></h2>
          <Link href="/channel/refund" className="text-14 text-muted-foreground underline">Semua refund</Link>
        </div>
        {accList}
        {transfer.length > 0 && <p className="text-14 font-medium">Sudah ACC · transfer lalu unggah bukti</p>}
        {transferList}
      </section>
    ) : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-24 font-semibold">Refund Website</h1>
        <p className="text-14 text-muted-foreground">Buka tombol refund (aktif 3 hari) → pembeli ajukan di riwayat pesanan tirtonic.com → Direksi ACC. GoPay/QRIS/ShopeePay/kartu dll: dana kembali otomatis lewat Midtrans saat ACC. VA/transfer: admin transfer manual ke tujuan pembeli lalu tandai selesai. Selesai = pesanan Batal + stok kembali + WA ke pembeli.</p>
      </div>
      {error && <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-14 text-destructive">{error}</p>}

      <section className="space-y-3">
        <h2 className="font-semibold">Menunggu ACC Direksi <span className="tabular-nums text-muted-foreground">{acc.length}</span></h2>
        {!acc.length && <p className="text-14 text-muted-foreground">Tidak ada.</p>}
        {accList}
      </section>

      {transfer.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Menunggu transfer manual <span className="tabular-nums text-muted-foreground">{transfer.length}</span></h2>
          {transferList}
        </section>
      )}

      {aktif.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Tombol refund aktif <span className="tabular-nums text-muted-foreground">{aktif.length}</span></h2>
          {aktif.map((r) => (
            <Kartu key={r.id} r={r}>
              <SubmitButton loading={!!pending} size="sm" variant="outline" disabled={pending} onClick={() => run(() => tutupRefund(r.order.invoice))}>Matikan tombol</SubmitButton>
            </Kartu>
          ))}
        </section>
      )}

      <section className="space-y-3 rounded-lg border bg-card p-4">
        <h2 className="font-semibold">Buka refund untuk pesanan</h2>
        <form className="flex gap-2">
          <Input name="q" defaultValue={q} placeholder="Invoice, nama, atau nomor HP pembeli" />
          <SubmitButton type="submit" variant="outline">Cari</SubmitButton>
        </form>
        {q && !orders.length && !error && <p className="text-14 text-muted-foreground">Tidak ada pesanan lunas yang cocok.</p>}
        <div className="divide-y">
          {orders.map((o) => (
            <div key={o.invoice} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <p className="font-medium">{o.invoice} · {o.nama}</p>
                <p className="text-14 text-muted-foreground">+{o.telepon} · {rp(o.total)} · {o.metodeBayar ?? "-"} · {o.status}</p>
              </div>
              {o.refund && o.refund.status !== "DITOLAK" ? (
                <span className="text-14 text-muted-foreground">{STATUS[o.refund.status] ?? o.refund.status}</span>
              ) : (
                <SubmitButton loading={!!pending} size="sm" disabled={pending} onClick={() => run(() => bukaRefund(o.invoice))}>Buka refund 3 hari</SubmitButton>
              )}
            </div>
          ))}
        </div>
      </section>

      {riwayat.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Riwayat 60 hari</h2>
          {riwayat.map((r) => <Kartu key={r.id} r={r} />)}
        </section>
      )}
      <p className="text-12 text-muted-foreground"><Link href="/notifikasi" className="underline">Notifikasi</Link> masuk ke Direksi saat pembeli mengajukan.</p>
    </div>
  );
}

import type { Metadata } from "next";
import { prisma } from "@/server/db";
import { TOK_RE } from "@/server/studio/share-link";
import { JENIS, type Jenis } from "@/server/after-sales";
import { FormCustomer } from "@/components/after-sales/form-customer";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pengajuan — Tirtonic", robots: { index: false, follow: false } };

/** Form publik after sales: customer isi alasan, foto barang, foto nota, video unboxing. */
export default async function AfterSalesForm({ params }: { params: Promise<{ tok: string }> }) {
  const { tok } = await params;
  const r = TOK_RE.test(tok) ? await prisma.afterSales.findUnique({ where: { tok }, select: { jenis: true, status: true, notaNo: true, nama: true } }) : null;
  const jenis = r ? JENIS[r.jenis as Jenis] ?? r.jenis : "";
  return (
    <main className="mx-auto min-h-dvh max-w-md space-y-5 px-4 py-8">
      <div className="space-y-1">
        <p className="text-13 text-muted-foreground">Tirtonic Tennis Store</p>
        <h1 className="text-[22px] font-semibold">{r ? `Pengajuan ${jenis.toLowerCase()}` : "Tautan tidak tersedia"}</h1>
        {r && <p className="text-14 text-muted-foreground">Pesanan {r.notaNo}{r.nama ? ` · ${r.nama}` : ""}</p>}
      </div>
      {!r || r.status === "BATAL" ? (
        <p className="text-14 text-muted-foreground">Tautan ini tidak benar atau sudah tidak berlaku. Hubungi admin Tirtonic lewat WhatsApp.</p>
      ) : r.status !== "LINK" ? (
        <p className="rounded-lg border bg-card p-4 text-14">Pengajuan sudah terkirim. Kami kabari perkembangannya lewat WhatsApp.</p>
      ) : (
        <FormCustomer tok={tok} jenis={r.jenis} />
      )}
    </main>
  );
}

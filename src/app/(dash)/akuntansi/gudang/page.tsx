import { requireAk } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { cutoff, hariIni, isTgl, awalHari, akhirHari, saldoPer, tglWib } from "@/server/akuntansi";
import { PostingForm } from "@/components/akuntansi/posting-form";
import { Judul, Pesan, Kotak, Tabel, Belum, Periode, rp, awalBulan } from "@/components/akuntansi/ui";

export default async function GudangPage({ searchParams }: { searchParams: Promise<{ dari?: string; sampai?: string; ok?: string; err?: string }> }) {
  await requireAk("gudang");
  const sp = await searchParams;
  if (!(await cutoff())) return (<div className="space-y-5"><Judul judul="Barang Masuk & Nilai" /><Belum /></div>);
  const dari = isTgl(sp.dari) ? sp.dari : awalBulan();
  const sampai = isTgl(sp.sampai) ? sp.sampai : hariIni();
  const rentang = { gte: awalHari(dari), lte: akhirHari(sampai) };
  const [produk, dok, jurnal, akun] = await Promise.all([
    prisma.rawProduct.findMany({ where: { OR: [{ status: "STOCK", qcAt: rentang }, { status: "QC", createdAt: rentang }] }, select: { batchId: true, status: true, qty: true, unitPrice: true, currency: true, supplier: true, notaDate: true, qcAt: true, createdAt: true } }),
    prisma.wmsDok.findMany({ where: { jenis: "TERIMA", at: rentang }, orderBy: { at: "desc" }, take: 100 }),
    prisma.akJurnal.findMany({ where: { sumber: "TERIMA" }, select: { refId: true, no: true } }),
    saldoPer(sampai),
  ]);
  const sudah = new Map(jurnal.map((j) => [j.refId, j.no]));
  const batch = new Map<string, { supplier: string | null; status: string; qty: number; nilai: number; currency: string; tgl: Date }>();
  for (const p of produk) {
    const b = batch.get(p.batchId) ?? { supplier: p.supplier, status: p.status, qty: 0, nilai: 0, currency: p.currency, tgl: p.qcAt ?? p.createdAt };
    b.qty += p.qty;
    b.nilai += p.qty * p.unitPrice;
    if (p.status === "QC") b.status = "QC";
    batch.set(p.batchId, b);
  }
  const persediaan = akun.filter((a) => a.tipe === "INTR" && a.saldo !== 0);
  return (
    <div className="space-y-5">
      <Judul judul="Barang Masuk & Nilai" ket="Barang lolos QC menambah persediaan dan utang pembelian belum ditagih. Nilai dari harga modal di nota Purchasing.">
        <Periode dari={dari} sampai={sampai} />
      </Judul>
      <Pesan sp={sp} />
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Kotak judul="Nota pembelian (Purchasing → QC)">
          <Tabel kolom={["Tanggal", "Supplier", "Status", "Qty", "Nilai", "Jurnal"]} angka={[3, 4]}>
            {[...batch].map(([id, b]) => (
              <tr key={id}>
                <td className="whitespace-nowrap tabular-nums">{tglWib(b.tgl)}</td>
                <td>{b.supplier ?? "-"}</td>
                <td className="text-muted-foreground">{b.status === "QC" ? "Menunggu QC" : "Lolos QC"}</td>
                <td className="n">{b.qty}</td>
                <td className="n">{b.currency !== "IDR" ? `${b.currency} ${rp(b.nilai)}` : rp(b.nilai)}</td>
                <td className="text-13">{sudah.get(id) ?? (b.status === "QC" ? "-" : <span className="text-yellow-600">belum</span>)}</td>
              </tr>
            ))}
          </Tabel>
        </Kotak>
        <Kotak judul={`Nilai persediaan per ${sampai}`}>
          {persediaan.map((a) => (
            <div key={a.kode} className="flex justify-between gap-3 text-14"><span>{a.nama}</span><span className="tabular-nums">{rp(a.saldo)}</span></div>
          ))}
          <div className="mt-1 flex justify-between border-t pt-1 text-14 font-medium"><span>Total</span><span className="tabular-nums">{rp(persediaan.reduce((s, a) => s + a.saldo, 0))}</span></div>
        </Kotak>
      </div>
      <Kotak judul="Bukukan barang masuk">
        <PostingForm dari={dari} sampai={sampai} sumber={["TERIMA"]} balik="/akuntansi/gudang" />
      </Kotak>
      {dok.length > 0 && (
        <Kotak judul="Barang Masuk WMS (tanpa nota Purchasing)">
          <p className="mb-2 text-13 text-muted-foreground">Dokumen ini tidak punya harga, jadi tidak dibukukan otomatis. Kalau ada nilainya, minta Finance mencatat lewat faktur pembelian.</p>
          <Tabel kolom={["No", "Tanggal", "Supplier", "Ref", "Barang"]} angka={[4]}>
            {dok.map((d) => (
              <tr key={d.id}>
                <td className="whitespace-nowrap">{d.no}</td>
                <td className="whitespace-nowrap tabular-nums">{tglWib(d.at)}</td>
                <td>{d.pihak ?? "-"}</td>
                <td className="text-muted-foreground">{d.ref ?? "-"}</td>
                <td className="n">{(d.items as { qty?: number }[]).reduce((s, i) => s + (Number(i.qty) || 0), 0)}</td>
              </tr>
            ))}
          </Tabel>
        </Kotak>
      )}
    </div>
  );
}

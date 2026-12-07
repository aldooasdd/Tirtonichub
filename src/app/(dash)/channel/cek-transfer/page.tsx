import { requireMenu } from "@/server/auth/akses";
import { webChatOrders, websiteReady } from "@/server/marketplace/website";
import { CekTransferAksi } from "@/components/channel/cek-transfer";

export const dynamic = "force-dynamic";
const rp = (n: number) => "Rp" + n.toLocaleString("id-ID");
const jam = (s: string | null) => (s ? new Date(s).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }) : "-");

/** Antrean verifikasi transfer pesanan dari chat (Finance / Owner). */
export default async function CekTransferPage() {
  await requireMenu("cek-transfer", "view");
  let gagal = "";
  const semua = websiteReady() ? await webChatOrders().catch((e: Error) => ((gagal = e.message), [])) : ((gagal = "POINTS_API_SECRET belum diisi."), []);
  const tunggu = semua
    .filter((o) => o.status === "PENDING" && o.kurir)
    .sort((a, b) => Number(b.statusCek === "PERLU_CEK") - Number(a.statusCek === "PERLU_CEK") || a.createdAt.localeCompare(b.createdAt));
  return (
    <div className="space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-20 font-semibold">Cek Transfer</h1>
        <p className="text-14 text-muted-foreground">Pesanan dari chat yang menunggu transfer. Cocokkan nominal persis di mutasi rekening, lalu setujui.</p>
      </div>
      {gagal && <p className="text-14 text-destructive">tirtonic.com: {gagal}</p>}
      {!gagal && !tunggu.length && <p className="text-14 text-muted-foreground">Tidak ada transfer yang menunggu.</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        {tunggu.map((o) => (
          <div key={o.kode} className={`space-y-2 rounded-lg border p-4 text-14 ${o.statusCek === "PERLU_CEK" ? "border-warning" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{o.invoice} · {o.nama}</p>
                <p className="text-12 text-muted-foreground">{o.telepon} · dibuat {jam(o.createdAt)} · batas {jam(o.expiresAt)}</p>
              </div>
              {o.statusCek && <span className="rounded-full bg-warning/15 px-2 py-0.5 text-12 font-semibold">{o.statusCek === "PERLU_CEK" ? "Perlu cek" : "Ditolak"}</span>}
            </div>
            <p className="text-24 font-bold tabular-nums">{rp(o.total)}</p>
            <p className="text-12 text-muted-foreground">Subtotal {rp(o.subtotal)} + ongkir {rp(o.ongkir)} − kode unik {o.kodeUnik} · {o.kurir}</p>
            {o.catatanCek && <p className="text-12 text-destructive">Alasan tolak: {o.catatanCek}</p>}
            {o.bukti && (
              <a href={o.bukti} target="_blank" rel="noreferrer" className="inline-block text-12 font-semibold underline">Lihat bukti transfer</a>
            )}
            <CekTransferAksi kode={o.kode} />
          </div>
        ))}
      </div>
    </div>
  );
}

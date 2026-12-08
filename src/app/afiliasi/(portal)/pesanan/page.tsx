import { prisma } from "@/server/db";
import { requireAfiliator } from "@/server/afiliasi";
import { STATUS_AFILIASI } from "@/lib/afiliasi";

const rp = (n: number) => "Rp" + n.toLocaleString("id-ID");

export default async function AfiliasiPesananPage() {
  const a = await requireAfiliator();
  const rows = await prisma.afiliasiPesanan.findMany({ where: { afiliatorId: a.id }, orderBy: { createdAt: "desc" }, take: 200 });
  const selesai = rows.filter((r) => r.status === "DELIVERED").reduce((s, r) => s + r.untung, 0);
  const WEB = (process.env.TIRTONIC_WEB_URL || "https://www.tirtonic.com").replace(/\/$/, "");
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-20 font-semibold">Pesanan saya</h1>
        <p className="text-14 text-muted-foreground">Keuntungan dari pesanan selesai ditransfer Tirtonic ke rekening {a.bank} {a.noRekening}.</p>
      </div>
      <p className="rounded-md bg-muted p-3 text-14">Keuntungan pesanan selesai: <b className="text-success">{rp(selesai)}</b></p>
      {!rows.length && <p className="text-14 text-muted-foreground">Belum ada pesanan.</p>}
      <div className="divide-y rounded-lg border">
        {rows.map((r) => {
          return (
            <div key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3 text-14">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{r.invoice} · {r.nama}</p>
                <p className="text-12 text-muted-foreground">{r.createdAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })}</p>
              </div>
              <span className="rounded-full bg-muted px-2 py-0.5 text-12 font-semibold">{STATUS_AFILIASI[r.status] ?? r.status}</span>
              <span className="tabular-nums">{rp(r.subtotal)}</span>
              <span className="tabular-nums font-semibold text-success">+{rp(r.untung)}</span>
              {r.status === "PENDING" && <a href={`${WEB}/o/${r.kode}`} target="_blank" rel="noreferrer" className="text-12 underline">Link bayar</a>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

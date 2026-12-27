import Link from "next/link";
import { redirect } from "next/navigation";
import { transferBoleh } from "@/server/transfer-akses";
import { userNames } from "@/server/user-names";
import { BukaDus } from "@/components/wms/transfer";

/** Tujuan QR label dus: pertama kali → foto dus sebelum dibuka; sudah dibuka → tampilkan siapa & lanjut cek isi. */
export default async function BukaDusPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ dus?: string }> }) {
  const { id } = await params;
  const { t } = await transferBoleh(id);
  const dus = Number((await searchParams).dus) || 1;
  if (t.status !== "DIKIRIM") redirect(`/wms/transfer/${id}`);
  const lalu = ((t.dibuka as { dus: number; by: string; at: string }[] | null) ?? []).find((d) => d.dus === dus);
  const nama = await userNames([lalu?.by]);
  return (
    <div className="mx-auto max-w-lg space-y-4">
      <h1 className="text-24 font-semibold">{t.no}</h1>
      {lalu ? (
        <div className="space-y-3 rounded-lg border bg-card p-4 text-14">
          <p>Dus {dus} sudah dibuka oleh <b>{nama(lalu.by)}</b> pada {new Date(lalu.at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })}.</p>
          <Link href={`/wms/transfer/${id}#terima`} className="inline-block h-10 rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground">Cek isi barang</Link>
        </div>
      ) : (
        <BukaDus id={id} dus={Math.min(Math.max(1, dus), t.dus)} total={t.dus} />
      )}
    </div>
  );
}

import { redirect } from "next/navigation";

// Link "Tandai Mengetahui" di WA → detail transfer (tombol Mengetahui tampil untuk kepala cabang / Boss / Admin).
export default async function TahuPage({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/wms/transfer/${(await params).id}`);
}

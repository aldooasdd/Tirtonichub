import { redirect } from "next/navigation";

/** Komentar IG pindah ke Inbox → Sosial Media. */
export default async function KomentarIgPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  redirect(`/channel/inbox?s=IGK${m ? `&m=${m}` : ""}`);
}

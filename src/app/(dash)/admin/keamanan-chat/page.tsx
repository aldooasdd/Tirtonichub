import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/server/auth/rbac";
import { prisma } from "@/server/db";
import { userNames } from "@/server/user-names";
import { fmtWIB } from "@/lib/datetime";
import { daftarResmi, type Temuan } from "@/lib/keamanan-chat";
import { tandaiAlert } from "@/server/actions/keamanan-chat";

const STATUS = [["BARU", "Baru"], ["DITINDAK", "Ditindak"], ["AMAN", "Aman"], ["", "Semua"]] as const;
const JENIS: Record<string, string> = { rekening: "Rekening asing", nomor: "Nomor pribadi", frasa: "Frasa curiga" };

/** Tandai nilai temuan di dalam teks (rekening dicocokkan per digit, abaikan spasi/strip/titik). */
function Sorot({ text, temuan }: { text: string; temuan: Temuan[] }) {
  const pola = temuan.map((t) => (t.jenis === "frasa" ? t.nilai.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : t.nilai.replace(/^62/, "(?:\\+?62|0)").replace(/(\d)(?=\d)/g, "$1[ .-]?")));
  if (!pola.length) return <>{text}</>;
  const re = new RegExp(`(${pola.join("|")})`, "gi");
  return <>{text.split(re).map((p, i) => (i % 2 ? <mark key={i} className="rounded bg-amber-300/60 px-0.5 text-foreground">{p}</mark> : p))}</>;
}

/** Keamanan chat (khusus Boss): pesan berisi rekening/nomor asing atau ajakan transaksi di luar toko. */
export default async function KeamananChatPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const ctx = await requireAuth();
  if (!ctx.allRoles.includes("BOSS")) redirect("/beranda");
  const s = (await searchParams).s ?? "BARU";
  const rows = await prisma.chatAlert.findMany({ where: s ? { status: s } : {}, orderBy: { createdAt: "desc" }, take: 200 });
  const nama = await userNames(rows.map((r) => r.userId));
  const resmi = daftarResmi();

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-24 font-semibold">Keamanan Chat</h1>
        <p className="text-14 text-muted-foreground">Pesan WA, Instagram, Messenger, Shopee & Tokopedia yang menyebut rekening bukan milik toko, nomor pribadi, atau ajakan transaksi di luar toko. Admin tidak diberi tahu.</p>
      </div>
      {(!resmi.rekening.length || !resmi.nomor.length) && (
        <p className="rounded-md bg-amber-500/10 px-3 py-2 text-12 text-amber-700 dark:text-amber-400">
          Daftar resmi belum lengkap di server ({!resmi.rekening.length ? "KEAMANAN_REKENING" : ""}{!resmi.rekening.length && !resmi.nomor.length ? ", " : ""}{!resmi.nomor.length ? "KEAMANAN_NOMOR" : ""} kosong) — semua rekening / nomor dianggap asing.
        </p>
      )}
      <nav className="flex gap-1">
        {STATUS.map(([k, l]) => (
          <Link key={k} href={`/admin/keamanan-chat?s=${k}`} className={`rounded-md px-3 py-1.5 text-14 ${s === k ? "bg-primary font-medium text-primary-foreground" : "border text-muted-foreground"}`}>{l}</Link>
        ))}
      </nav>
      {rows.length === 0 && <p className="rounded-lg border bg-card p-6 text-center text-14 text-muted-foreground">Tidak ada laporan.</p>}
      <div className="space-y-2">
        {rows.map((r) => {
          const temuan = r.temuan as Temuan[];
          return (
            <div key={r.id} className="space-y-2 rounded-lg border bg-card p-3 text-14">
              <div className="flex flex-wrap items-center gap-2 text-12 text-muted-foreground">
                <span>{fmtWIB(r.createdAt)}</span>
                <span className="rounded-full bg-muted px-2 py-0.5 font-medium text-foreground">{r.akun}</span>
                <span>{r.dir === "out" ? `Admin: ${r.userId ? nama(r.userId) : "dari HP / app"}` : "Dari pelanggan"}</span>
                <span>· Pelanggan: {r.nama ?? "-"} ({r.kontak})</span>
                {temuan.map((t, i) => <span key={i} className="rounded-full bg-destructive/10 px-2 py-0.5 font-semibold text-destructive">{JENIS[t.jenis]}: {t.nilai}</span>)}
              </div>
              <p className="whitespace-pre-wrap"><Sorot text={r.text} temuan={temuan} /></p>
              <form action={tandaiAlert} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={r.id} />
                <input name="catatan" defaultValue={r.catatan ?? ""} placeholder="Catatan (opsional)" className="h-8 min-w-48 flex-1 rounded-md border bg-background px-2 text-12" />
                <button name="status" value="AMAN" className="h-8 rounded-md border px-3 text-12">Aman (salah deteksi)</button>
                <button name="status" value="DITINDAK" className="h-8 rounded-md bg-destructive px-3 text-12 font-semibold text-white">Ditindak</button>
                <Link href={`/channel/inbox?c=${encodeURIComponent(r.threadKey)}`} className="text-12 text-primary underline">Buka chat</Link>
                {r.status !== "BARU" && <span className="text-12 text-muted-foreground">Status: {r.status === "AMAN" ? "Aman" : "Ditindak"}</span>}
              </form>
            </div>
          );
        })}
      </div>
    </div>
  );
}

import { requireMenu } from "@/server/auth/akses";
import { prisma } from "@/server/db";
import { MENU, PERAN, LEVEL_LABEL, type Level } from "@/lib/akses";
import { hapusIzinUser, simpanIzinUser, simpanMatriks } from "@/server/actions/akses";
import { SubmitButton } from "@/components/ui/submit-button";

const LEVELS: Level[] = ["manage", "view", "none"];
const menus = MENU.filter((m) => m.key !== "peran");
const sel = "rounded-md border bg-background px-2 py-1 text-12";

/** Owner: atur hak akses menu Channel per peran + izin khusus per orang (brief Hak Akses Peran, 7 Des 2026). */
export default async function PeranPage() {
  await requireMenu("peran", "view");
  const [timpa, izin, users] = await Promise.all([
    prisma.aksesPeran.findMany(),
    prisma.aksesUser.findMany({ orderBy: { updatedAt: "desc" } }),
    prisma.user.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true } }),
  ]);
  const nilai = (p: (typeof PERAN)[number], m: (typeof menus)[number]) =>
    (timpa.find((t) => t.role === p.key && t.menuKey === m.key)?.level as Level | undefined) ?? m[p.key];
  const nama = new Map(users.map((u) => [u.id, u.fullName]));
  const label = new Map(MENU.map((m) => [m.key, m.label]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-24 font-semibold">Hak Akses Peran</h1>
        <p className="text-14 text-muted-foreground">
          Menu Tirtonic Channel per peran. Kelola = lihat & ubah, Lihat = hanya baca, – = menu disembunyikan. Owner (Direksi & Admin) selalu Kelola semua.
          Satu orang dengan beberapa peran mendapat akses tertinggi dari semua perannya. Perubahan berlaku saat halaman dimuat ulang.
        </p>
      </div>

      <form action={simpanMatriks} className="space-y-3 overflow-x-auto rounded-lg border bg-card p-3">
        <table className="w-full text-14">
          <thead>
            <tr className="text-left text-12 text-muted-foreground">
              <th className="p-2">Menu</th>
              {PERAN.map((p) => <th key={p.key} className="p-2">{p.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {menus.map((m) => (
              <tr key={m.key} className="border-t">
                <td className="p-2 font-medium">{m.label}</td>
                {PERAN.map((p) => (
                  <td key={p.key} className="p-2">
                    <select name={`${p.key}:${m.key}`} defaultValue={nilai(p, m)} className={sel}>
                      {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}{l === m[p.key] ? " (bawaan)" : ""}</option>)}
                    </select>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <SubmitButton type="submit">Simpan matriks</SubmitButton>
      </form>

      <section className="space-y-3 rounded-lg border bg-card p-3">
        <h2 className="text-16 font-semibold">Izin khusus orang</h2>
        <p className="text-12 text-muted-foreground">Menang atas izin perannya, mis. Inbox untuk Zaki (Tirtonic Studio).</p>
        <ul className="divide-y text-14">
          {izin.map((z) => (
            <li key={z.id} className="flex items-center justify-between gap-2 py-2">
              <span>{nama.get(z.userId) ?? z.userId} · {label.get(z.menuKey) ?? z.menuKey} · <b>{LEVEL_LABEL[z.level as Level] ?? z.level}</b></span>
              <form action={hapusIzinUser}>
                <input type="hidden" name="id" value={z.id} />
                <SubmitButton type="submit" variant="outline" size="sm">Hapus</SubmitButton>
              </form>
            </li>
          ))}
          {!izin.length && <li className="py-2 text-muted-foreground">Belum ada.</li>}
        </ul>
        <form action={simpanIzinUser} className="flex flex-wrap items-center gap-2">
          <select name="userId" required className={sel} defaultValue="">
            <option value="" disabled>Pilih orang…</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
          </select>
          <select name="menuKey" className={sel}>
            {menus.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
          <select name="level" className={sel}>
            {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
          </select>
          <SubmitButton type="submit" size="sm">Tambah</SubmitButton>
        </form>
      </section>
    </div>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { pindahAset, simpanAset, type AsetInput } from "@/server/actions/aset";
import { JENIS_ASET, PROFIL_BAWAAN, STATUS_ASET } from "@/lib/mesin-senar";
import { SubmitButton } from "@/components/ui/submit-button";

type Aset = AsetInput & { id: string; branchId: string | null; counter: { nilai: number; tanggal: string } | null };
type Branch = { id: string; name: string };

const kosong: AsetInput = { kode: "", nama: "", jenis: "MESIN_SENAR", status: "AKTIF", branchId: null, profil: { digit: 8, petunjuk: "" } };
const field = "h-9 w-full rounded-md border bg-background px-3 text-14";

export function AsetClient({ aset, branches }: { aset: Aset[]; branches: Branch[] }) {
  const [edit, setEdit] = useState<AsetInput | null>(null);
  const [pindah, setPindah] = useState<Aset | null>(null);
  const nama = (id: string | null) => branches.find((b) => b.id === id)?.name ?? "Gudang / kantor";
  const lokasi = [...new Set(aset.map((a) => a.branchId))];

  return (
    <div className="space-y-4">
      <Button onClick={() => setEdit(kosong)}>Tambah aset</Button>
      {edit && <FormAset a={edit} branches={branches} tutup={() => setEdit(null)} />}
      {pindah && <FormPindah a={pindah} branches={branches} tutup={() => setPindah(null)} />}
      {aset.length === 0 && <p className="text-13 text-muted-foreground">Belum ada aset.</p>}
      {lokasi.map((loc) => (
        <div key={loc ?? "-"} className="overflow-x-auto rounded-xl border bg-card">
          <p className="border-b px-4 py-2 text-14 font-medium">{nama(loc)}</p>
          <table className="w-full text-13">
            <tbody>
              {aset.filter((a) => a.branchId === loc).map((a) => (
                <tr key={a.id} className="border-b last:border-0">
                  <td className="px-4 py-2 font-medium">{a.kode}</td>
                  <td className="px-4 py-2">{a.nama}<span className="block text-12 text-muted-foreground">{[JENIS_ASET[a.jenis as keyof typeof JENIS_ASET], a.merek, a.model, a.serial].filter(Boolean).join(" · ")}</span></td>
                  <td className="px-4 py-2">{STATUS_ASET[a.status as keyof typeof STATUS_ASET]}</td>
                  <td className="px-4 py-2 tabular-nums">{a.jenis === "MESIN_SENAR" ? (a.counter ? `Counter ${a.counter.nilai} (${a.counter.tanggal.split("-").reverse().join("/")})` : "Belum ada bacaan") : ""}</td>
                  <td className="px-4 py-2 text-right whitespace-nowrap">
                    <button onClick={() => setEdit(a)} className="mr-2 text-13 underline">Edit</button>
                    <button onClick={() => setPindah(a)} className="text-13 underline">Pindahkan</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function FormAset({ a, branches, tutup }: { a: AsetInput; branches: Branch[]; tutup: () => void }) {
  const router = useRouter();
  const [v, setV] = useState<AsetInput>({ ...a, profil: a.profil ?? { digit: 8, petunjuk: "" } });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<AsetInput>) => setV((x) => ({ ...x, ...p }));
  async function simpan() {
    setBusy(true);
    const r = await simpanAset(v);
    setBusy(false);
    if (!r.ok) return setMsg(r.message);
    tutup();
    router.refresh();
  }
  return (
    <div className="space-y-3 rounded-xl border bg-card p-4">
      <p className="text-14 font-medium">{v.id ? `Edit ${v.kode}` : "Aset baru"}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <L t="Kode *"><input value={v.kode} onChange={(e) => set({ kode: e.target.value })} placeholder="MSN-01" className={field} /></L>
        <L t="Nama *"><input value={v.nama} onChange={(e) => set({ nama: e.target.value })} placeholder="Mesin senar Jogja 1" className={field} /></L>
        <L t="Jenis"><select value={v.jenis} onChange={(e) => set({ jenis: e.target.value })} className={field}>{Object.entries(JENIS_ASET).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></L>
        <L t="Merek"><input value={v.merek ?? ""} onChange={(e) => set({ merek: e.target.value })} placeholder="Yonex" className={field} /></L>
        <L t="Model">
          <input value={v.model ?? ""} list="model-mesin" onChange={(e) => { const m = e.target.value; set({ model: m, ...(PROFIL_BAWAAN[m] && v.jenis === "MESIN_SENAR" ? { profil: PROFIL_BAWAAN[m] } : {}) }); }} placeholder="Precision 9.0" className={field} />
          <datalist id="model-mesin">{Object.keys(PROFIL_BAWAAN).map((m) => <option key={m} value={m} />)}</datalist>
        </L>
        <L t="Nomor seri"><input value={v.serial ?? ""} onChange={(e) => set({ serial: e.target.value })} className={field} /></L>
        {!v.id && <L t="Lokasi"><select value={v.branchId ?? ""} onChange={(e) => set({ branchId: e.target.value || null })} className={field}><option value="">Gudang / kantor</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></L>}
        <L t="Status"><select value={v.status} onChange={(e) => set({ status: e.target.value })} className={field}>{Object.entries(STATUS_ASET).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></L>
        <L t="Tanggal beli"><input type="date" value={v.tglBeli ?? ""} onChange={(e) => set({ tglBeli: e.target.value || null })} className={field} /></L>
      </div>
      {v.jenis === "MESIN_SENAR" && (
        <div className="grid gap-3 rounded-lg bg-muted/40 p-3 sm:grid-cols-[120px_1fr]">
          <p className="text-12 text-muted-foreground sm:col-span-2">Logika hitung mesin ini (ikut saat mesin dipindah). Tarikan per raket = main + cross + knot.</p>
          <L t="Digit counter"><input value={v.profil?.digit ?? 8} onChange={(e) => set({ profil: { petunjuk: v.profil?.petunjuk ?? "", digit: Number(e.target.value.replace(/\D/g, "")) || 0 } })} inputMode="numeric" className={field} /></L>
          <L t="Letak counter di layar (untuk AI pembaca foto)"><input value={v.profil?.petunjuk ?? ""} onChange={(e) => set({ profil: { digit: v.profil?.digit ?? 8, petunjuk: e.target.value } })} placeholder="Counter = angka kecil di baris atas, abaikan tension" className={field} /></L>
        </div>
      )}
      <L t="Catatan"><input value={v.catatan ?? ""} onChange={(e) => set({ catatan: e.target.value })} className={field} /></L>
      {msg && <p className="text-12 text-destructive">{msg}</p>}
      <div className="flex gap-2">
        <SubmitButton loading={!!busy} disabled={busy} onClick={simpan}>Simpan</SubmitButton>
        <Button variant="outline" onClick={tutup}>Batal</Button>
      </div>
    </div>
  );
}

function FormPindah({ a, branches, tutup }: { a: Aset; branches: Branch[]; tutup: () => void }) {
  const router = useRouter();
  const [ke, setKe] = useState("");
  const [cabut, setCabut] = useState("");
  const [pasang, setPasang] = useState("");
  const [catatan, setCatatan] = useState("");
  const [msg, setMsg] = useState("");
  const mesin = a.jenis === "MESIN_SENAR";
  async function simpan() {
    const r = await pindahAset({ asetId: a.id, keBranchId: ke || null, counterCabut: cabut ? Number(cabut) : null, counterPasang: pasang ? Number(pasang) : null, catatan });
    if (!r.ok) return setMsg(r.message);
    tutup();
    router.refresh();
  }
  return (
    <div className="space-y-3 rounded-xl border bg-card p-4">
      <p className="text-14 font-medium">Pindahkan {a.kode} · {a.nama}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <L t="Ke"><select value={ke} onChange={(e) => setKe(e.target.value)} className={field}><option value="">Gudang / kantor</option>{branches.filter((b) => b.id !== a.branchId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></L>
        {mesin && a.branchId && <L t="Counter saat dicabut *"><input value={cabut} onChange={(e) => setCabut(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={field} /></L>}
        {mesin && <L t="Counter saat dipasang"><input value={pasang} onChange={(e) => setPasang(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={field} /></L>}
      </div>
      {mesin && <p className="text-12 text-muted-foreground">Counter saat dicabut = counter akhir hari ini di cabang lama. Di cabang baru, mesin ikut difoto saat buka kasir besok.</p>}
      <L t="Catatan"><input value={catatan} onChange={(e) => setCatatan(e.target.value)} className={field} /></L>
      {msg && <p className="text-12 text-destructive">{msg}</p>}
      <div className="flex gap-2">
        <Button onClick={simpan}>Pindahkan</Button>
        <Button variant="outline" onClick={tutup}>Batal</Button>
      </div>
    </div>
  );
}

function L({ t, children }: { t: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="block text-12 text-muted-foreground">{t}</span>
      {children}
    </label>
  );
}

import { requireAfiliator } from "@/server/afiliasi";
import { Pengaturan } from "@/components/afiliasi/pengaturan";

export default async function AfiliasiPengaturanPage() {
  const a = await requireAfiliator();
  return (
    <div className="max-w-xl space-y-4">
      <div>
        <h1 className="text-20 font-semibold">Pengaturan</h1>
        <p className="text-14 text-muted-foreground">Ubah data akun & rekening untuk transfer saldo.</p>
      </div>
      <Pengaturan awal={{ nama: a.nama, alamat: a.alamat, wa: a.waNumber, bank: a.bank, noRekening: a.noRekening }} />
    </div>
  );
}

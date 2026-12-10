import { UJI_CLS } from "@/lib/roles";

// Semua halaman akuntansi = uji coba pengganti Accurate. Transaksi resmi tetap lewat Finance/Accurate.
export default function AkuntansiLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 rounded-lg border border-yellow-500/30 bg-yellow-500/5 px-4 py-2 text-13">
        <span className={`font-medium ${UJI_CLS}`}>Uji coba</span>
        <span className="text-muted-foreground">Akuntansi pengganti Accurate. Pembukuan resmi tetap di Accurate sampai uji paralel cocok.</span>
      </div>
      {children}
    </div>
  );
}

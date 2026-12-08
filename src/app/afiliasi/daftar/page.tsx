import { DarkGradientBg } from "@/components/ui/elegant-dark-pattern";
import { DaftarAfiliator } from "@/components/afiliasi/auth";

export const metadata = { title: "Daftar Affiliator · Tirtonic" };

export default function AfiliasiDaftarPage() {
  return (
    <DarkGradientBg>
      <div className="flex min-h-dvh items-center justify-center p-4">
        <div className="w-full max-w-sm"><DaftarAfiliator /></div>
      </div>
    </DarkGradientBg>
  );
}

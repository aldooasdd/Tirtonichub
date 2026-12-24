"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Muat ulang data halaman tiap `detik` (layar login Bardi / foto kamera terbaru). */
export function MuatUlang({ detik }: { detik: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), detik * 1000);
    return () => clearInterval(t);
  }, [router, detik]);
  return null;
}

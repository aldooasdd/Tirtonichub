"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Globe } from "lucide-react";
import { pushProductToWeb, pushProductToWebPo } from "@/server/actions/produk-master";
import { SubmitButton } from "@/components/ui/submit-button";

/** Export 1 produk Tokopedia / Shopee ke tirtonic.com (detail, foto, varian, stok). Kalau sudah ada di web → ditimpa. */
export function PushWebButton({ itemId, onWeb, platform = "TOKOPEDIA", po = false }: { itemId: string; onWeb: boolean; platform?: "TOKOPEDIA" | "SHOPEE"; po?: boolean }) {
  const sumber = platform === "SHOPEE" ? "Shopee" : "Tokopedia";
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div className="flex flex-col items-start gap-1">
      <SubmitButton polos loading={!!pending}
        type="button"
        disabled={pending}
        onClick={() =>
          (po || !onWeb || confirm(`Produk ini sudah ada di tirtonic.com. Timpa dengan data ${sumber} (nama, foto, deskripsi, varian, harga, stok)?`)) &&
          start(async () => {
            const r = await (po ? pushProductToWebPo(itemId) : pushProductToWeb(itemId, platform)).catch(() => ({ ok: false, message: "Gagal. Coba lagi." }));
            setMsg({ ok: r.ok, text: r.message ?? "" });
            if (r.ok) router.refresh();
          })
        }
        className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-md border px-2.5 text-12 font-medium text-sky-600 disabled:opacity-40"
      >
        <Globe className="size-3.5" /> {po ? "Export sebagai PO" : onWeb ? "Export ulang" : "Export ke Web"}{platform === "SHOPEE" && <span className="text-orange-600">(Shopee)</span>}
      </SubmitButton>
      {msg && <p className={`max-w-[160px] text-12 ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p>}
    </div>
  );
}

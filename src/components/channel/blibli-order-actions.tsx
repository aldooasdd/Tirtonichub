"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Printer, Truck } from "lucide-react";
import { blibliAturKirim, blibliLabelPdf } from "@/server/actions/blibli-orders";
import { SubmitButton } from "@/components/ui/submit-button";

const btn = "inline-flex h-8 items-center gap-1.5 rounded-md border bg-background px-2.5 text-12 font-medium hover:bg-muted disabled:opacity-50";

/** Aksi pesanan Blibli: atur kirim (buat paket) & cetak label. */
export function BlibliOrderActions({ id, status, packageId }: { id: string; status: string; packageId: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const aktif = !["UNPAID", "ON_HOLD", "CANCELLED", "IN_CANCEL", "COMPLETED"].includes(status);
  if (!aktif) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {!packageId && (
        <SubmitButton polos loading={!!pending} className={btn} disabled={pending} onClick={() => start(async () => { const r = await blibliAturKirim(id); setMsg(r.message ?? ""); if (r.ok) router.refresh(); })}>
          <Truck className="size-4" /> Atur kirim
        </SubmitButton>
      )}
      {packageId && (
        <SubmitButton polos loading={!!pending}
          className={btn}
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await blibliLabelPdf(id);
              if (!r.ok || !r.data) return setMsg(r.ok ? "Label kosong." : r.message);
              const b = Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0));
              window.open(URL.createObjectURL(new Blob([b], { type: "application/pdf" })), "_blank");
            })
          }
        >
          <Printer className="size-4" /> Label
        </SubmitButton>
      )}
      {msg && <span className="text-12 text-muted-foreground">{msg}</span>}
    </div>
  );
}

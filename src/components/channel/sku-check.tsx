"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, Check, FileUp, ScanLine, Send, Undo2, X } from "lucide-react";
import { confirmSaran, confirmSaranBulk, loadSkuCheckFile, markMissing, pushCheckedSkus, reopenCheck, saveNoSku, saveNoSkuAll, setScannedSku } from "@/server/actions/sku-check";
import { SubmitButton } from "@/components/ui/submit-button";

type Res = { ok: boolean; message?: string };
const toBase64 = (f: File) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] ?? "");
    r.onerror = rej;
    r.readAsDataURL(f);
  });

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = (fn: () => Promise<Res>) =>
    start(async () => {
      const r = await fn().catch(() => ({ ok: false, message: "Gagal. Muat ulang halaman." }));
      setMsg({ ok: r.ok, text: r.message ?? "" });
      if (r.ok) router.refresh();
    });
  return { pending, msg, run };
}

export function SkuCheckCard(p: {
  groupKey: string; name: string; variant: string | null; image: string | null; shops: string[];
  status: string; sku: string | null; saranNama: string | null; saranUpc: string | null; saranStok: number | null; checkedBy: string | null;
}) {
  const { pending, msg, run } = useRun();
  const [scan, setScan] = useState("");
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-14 font-medium disabled:opacity-40";
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="flex gap-3">
        {p.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- foto dari CDN marketplace
          <img src={p.image} alt="" loading="lazy" className="size-16 shrink-0 rounded-md border object-cover" />
        ) : (
          <span className="size-16 shrink-0 rounded-md bg-muted" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <p className="font-medium leading-snug">{p.name}</p>
          <p className="text-12 text-muted-foreground">{p.variant ? `${p.variant} · ` : ""}{p.shops.join(", ")}</p>
          {p.saranNama ? (
            <p className="mt-1 rounded-md bg-amber-500/10 px-2 py-1 text-12">
              Saran Accurate: <b>{p.saranNama}</b>
              {p.saranUpc ? <> · UPC <span className="font-mono">{p.saranUpc}</span></> : " · tanpa UPC"}
              {p.saranStok != null ? ` · stok ${p.saranStok}` : ""}
            </p>
          ) : (
            p.status === "pending" && <p className="mt-1 text-12 text-muted-foreground">Tidak ketemu di Accurate — scan barcode barangnya.</p>
          )}
        </div>
      </div>

      {p.status === "pending" || p.status === "nosku" ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {p.saranUpc && (
            <SubmitButton polos loading={!!pending} type="button" disabled={pending} onClick={() => run(() => confirmSaran(p.groupKey))} className={`${btn} border-emerald-600 bg-emerald-600 text-white`}>
              <Check className="size-4" /> Benar
            </SubmitButton>
          )}
          <form
            className="flex min-w-[220px] flex-1 items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (scan.trim()) run(() => setScannedSku(p.groupKey, scan));
            }}
          >
            <ScanLine className="size-4 shrink-0 text-muted-foreground" />
            <input value={scan} onChange={(e) => setScan(e.target.value)} placeholder="Scan barcode / ketik SKU" aria-label="SKU" className="h-9 min-w-0 flex-1 rounded-md border bg-background px-2 font-mono text-14" />
            <SubmitButton polos loading={!!pending} type="submit" disabled={pending || !scan.trim()} className={`${btn} border-primary bg-primary text-primary-foreground`}>
              {"Simpan"}
            </SubmitButton>
          </form>
          {p.status === "pending" && (
            <SubmitButton polos loading={!!pending} type="button" disabled={pending} onClick={() => run(() => saveNoSku(p.groupKey))} className={btn}>
              <Archive className="size-4" /> Simpan tanpa SKU
            </SubmitButton>
          )}
          <SubmitButton polos loading={!!pending} type="button" disabled={pending} onClick={() => run(() => markMissing(p.groupKey))} className={`${btn} text-destructive`}>
            <X className="size-4" /> Tidak ada di toko
          </SubmitButton>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-12">
          <span className={p.status === "done" ? "text-emerald-600" : "text-destructive"}>
            {p.status === "done" ? <>SKU <span className="font-mono font-semibold">{p.sku}</span></> : "Tidak ada di toko"}
            {p.checkedBy ? ` · dicek ${p.checkedBy}` : ""}
          </span>
          <SubmitButton polos loading={!!pending} type="button" disabled={pending} onClick={() => run(() => reopenCheck(p.groupKey))} className="inline-flex items-center gap-1 text-muted-foreground disabled:opacity-40">
            <Undo2 className="size-3.5" /> Cek ulang
          </SubmitButton>
        </div>
      )}
      {msg && <p className={`mt-1 text-12 ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p>}
    </div>
  );
}

/** replace = Ganti file: antrian "belum dicek" lama dibuang, diganti isi file baru. */
export function SkuCheckLoad({ replace = false }: { replace?: boolean }) {
  const { pending, msg, run } = useRun();
  return (
    <div className="space-y-1">
      <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-14 font-medium">
        <FileUp className="size-4" /> {pending ? "Memuat…" : replace ? "Ganti file" : "Upload file hasil cocok Accurate (.xlsx)"}
        <input
          type="file"
          accept=".xlsx"
          className="hidden"
          disabled={pending}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (replace && !confirm(`Ganti antrian dengan "${f.name}"? Barang yang belum dicek diganti isi file ini. Yang sudah dicek tetap.`)) return;
            run(async () => loadSkuCheckFile(await toBase64(f), replace));
          }}
        />
      </label>
      {msg && <p className={`text-12 ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p>}
    </div>
  );
}

/** Terima semua saran Accurate yang belum dicek (semua halaman, tanpa melihat filter). */
export function SkuCheckAll({ keys }: { keys: string[] }) {
  const router = useRouter();
  const [prog, setProg] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function go() {
    if (!confirm(`Terima ${keys.length} saran Accurate sekaligus sebagai SKU? Saran ini belum pasti cocok. SKU yang sudah dipakai barang lain ditambah angka acak. Belum dikirim ke marketplace.`)) return;
    let saved = 0, clash = 0, fail = 0;
    setMsg(null);
    try {
      for (let i = 0; i < keys.length; i += 25) {
        setProg(i);
        const r = await confirmSaranBulk(keys.slice(i, i + 25));
        saved += r.saved;
        clash += r.clash;
        fail += r.fail;
      }
      setMsg({ ok: !fail, text: `${saved} SKU tersimpan.${clash ? ` ${clash} di antaranya ditambah angka acak karena SKU sudah dipakai.` : ""}${fail ? ` ${fail} gagal, masih di Belum dicek.` : ""}` });
    } catch {
      setMsg({ ok: false, text: `Berhenti di tengah, minimal ${saved} SKU sudah tersimpan. Muat ulang lalu tekan lagi.` });
    }
    setProg(null);
    router.refresh();
  }

  if (!keys.length && !msg) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {keys.length > 0 && (
        <button type="button" disabled={prog != null} onClick={go} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-emerald-600 bg-emerald-600 px-3 text-14 font-medium text-white disabled:opacity-40">
          <Check className="size-4" /> {prog != null ? `Menyimpan ${prog}/${keys.length}…` : `Semua benar (${keys.length})`}
        </button>
      )}
      {msg && <p className={`text-12 ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p>}
    </div>
  );
}

/** Semua sisa Belum dicek → tanpa SKU. */
export function SkuCheckNoSkuAll({ count }: { count: number }) {
  const { pending, msg, run } = useRun();
  if (!count && !msg) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {count > 0 && (
        <SubmitButton polos loading={!!pending}
          type="button"
          disabled={pending}
          onClick={() => confirm(`Simpan ${count} barang yang belum dicek tanpa SKU? Barang pindah ke tab Tanpa SKU, SKU bisa diisi nanti.`) && run(() => saveNoSkuAll())}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-14 font-medium disabled:opacity-40"
        >
          <Archive className="size-4" /> {`Simpan semua tanpa SKU (${count})`}
        </SubmitButton>
      )}
      {msg && <p className={`text-12 ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p>}
    </div>
  );
}

export function SkuCheckPush({ unpushed }: { unpushed: number }) {
  const { pending, msg, run } = useRun();
  return (
    <div className="flex flex-col items-end gap-1">
      <SubmitButton polos loading={!!pending}
        type="button"
        disabled={pending || unpushed === 0}
        onClick={() => confirm(`Kirim ${unpushed} SKU hasil cek ke Shopee & Tokopedia sekarang?`) && run(() => pushCheckedSkus())}
        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-14 font-medium text-primary-foreground disabled:opacity-40"
      >
        <Send className="size-4" /> {`Kirim ke marketplace (${unpushed})`}
      </SubmitButton>
      {msg && <p className={`max-w-xs text-right text-12 ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p>}
    </div>
  );
}

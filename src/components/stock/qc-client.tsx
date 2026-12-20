"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { compressImage } from "@/lib/image";
import { qcDecision } from "@/server/actions/raw-products";
import { fmtInt } from "@/lib/money-input";
import { RupiahInput } from "@/components/ui/rupiah-input";
import { CATS } from "@/lib/media/schedule";
import { DraftRfid } from "@/components/channel/draft-rfid";
import { SubmitButton } from "@/components/ui/submit-button";

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onloadend = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

type Item = {
  id: string;
  name: string;
  brand: string | null;
  color: string | null;
  size: string | null;
  sku: string | null;
  qty: number;
  unit: string | null;
  sellPrice: number | null;
  supplier: string | null;
  notaDate: string | null;
  byName: string;
};

type FieldKey = "name" | "brand" | "cat" | "color" | "size" | "sku" | "qty" | "unit" | "sellPrice" | "supplier";

function defVal(i: Item, key: FieldKey): string {
  switch (key) {
    case "name": return i.name;
    case "brand": return i.brand ?? "";
    case "cat": return "";
    case "color": return i.color ?? "";
    case "size": return i.size ?? "";
    case "sku": return i.sku ?? "";
    case "qty": return String(i.qty);
    case "unit": return i.unit ?? "";
    case "sellPrice": return i.sellPrice != null ? String(i.sellPrice) : "";
    case "supplier": return i.supplier ?? "";
  }
}

export function QcClient({ items, cabang }: { items: Item[]; cabang: { id: string; label: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [form, setForm] = useState<Record<string, Partial<Record<FieldKey, string>>>>({});
  const [photo, setPhoto] = useState<Record<string, string>>({}); // id → base64 (tanpa prefix)
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const galeriRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const val = (i: Item, key: FieldKey) => form[i.id]?.[key] ?? defVal(i, key);
  const setField = (id: string, key: FieldKey, v: string) =>
    setForm((n) => ({ ...n, [id]: { ...n[id], [key]: v } }));

  async function onCapture(id: string, file?: File) {
    if (!file) return;
    try {
      const blob = await compressImage(file, 1280, 0.7);
      const b64 = await blobToBase64(blob);
      setPhoto((p) => ({ ...p, [id]: b64 }));
    } catch {
      alert("Foto tidak bisa dibaca. Coba ambil ulang.");
    }
  }

  function act(i: Item, decision: "STOCK" | "REJECTED") {
    if (decision === "STOCK") {
      if (!val(i, "name").trim()) {
        alert("Nama wajib diisi.");
        return;
      }
      if (!val(i, "sku").trim()) {
        alert("Scan / isi SKU barcode dulu sebelum loloskan.");
        return;
      }
      if (!photo[i.id]) {
        alert("Ambil foto dokumentasi produk dulu sebelum loloskan.");
        return;
      }
    }
    start(async () => {
      const r = await qcDecision(
        i.id,
        decision,
        decision === "STOCK"
          ? {
              name: val(i, "name"),
              brand: val(i, "brand"),
              cat: val(i, "cat") || null,
              color: val(i, "color"),
              size: val(i, "size"),
              sku: val(i, "sku"),
              qty: Number(val(i, "qty")) || undefined,
              unit: val(i, "unit"),
              sellPrice: Number(val(i, "sellPrice")) || undefined,
              supplier: val(i, "supplier"),
            }
          : undefined,
        decision === "STOCK" ? { base64: photo[i.id], mime: "image/jpeg" } : undefined,
      );
      if (!r.ok) alert(r.message);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <h1 className="text-24 font-semibold">Quality Control</h1>
      <div className="flex flex-col gap-3">
        {items.length === 0 && (
          <p className="rounded-lg border bg-card py-10 text-center text-muted-foreground">
            Tidak ada item menunggu QC.
          </p>
        )}
        {items.map((i) => (
          <div key={i.id} className="space-y-2 rounded-lg border bg-card p-4">
            <p className="text-12 text-muted-foreground">
              Dari: {i.byName}
              {i.notaDate ? ` · nota ${i.notaDate}` : ""}
            </p>
            <label className="block space-y-1">
              <span className="block text-12 text-muted-foreground">Nama barang</span>
              <Input value={val(i, "name")} onChange={(e) => setField(i.id, "name", e.target.value)} />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="block text-12 text-muted-foreground">Merek</span>
                <Input value={val(i, "brand")} onChange={(e) => setField(i.id, "brand", e.target.value)} placeholder="Nike, Babolat…" />
              </label>
              <label className="block space-y-1">
                <span className="block text-12 text-muted-foreground">Kategori</span>
                <select value={val(i, "cat")} onChange={(e) => setField(i.id, "cat", e.target.value)} className="h-10 w-full rounded-md border bg-background px-3 text-14 capitalize">
                  <option value="">Pilih kategori</option>
                  {Object.keys(CATS).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="block space-y-1">
                <span className="block text-12 text-muted-foreground">Warna</span>
                <Input value={val(i, "color")} onChange={(e) => setField(i.id, "color", e.target.value)} />
              </label>
              <label className="block space-y-1">
                <span className="block text-12 text-muted-foreground">Ukuran</span>
                <Input value={val(i, "size")} onChange={(e) => setField(i.id, "size", e.target.value)} />
              </label>
              <label className="block space-y-1">
                <span className="block text-12 text-muted-foreground">Satuan</span>
                <Input value={val(i, "unit")} onChange={(e) => setField(i.id, "unit", e.target.value)} placeholder="pcs" />
              </label>
              <label className="block space-y-1">
                <span className="block text-12 text-muted-foreground">Harga jual</span>
                <RupiahInput inputMode="numeric" value={fmtInt(val(i, "sellPrice"))} onChange={(e) => setField(i.id, "sellPrice", e.target.value.replace(/\D/g, ""))} />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="block text-12 text-muted-foreground">Supplier</span>
              <Input value={val(i, "supplier")} onChange={(e) => setField(i.id, "supplier", e.target.value)} />
            </label>
            <label className="block space-y-1">
              <span className="block text-12 text-muted-foreground">SKU barcode (scan produk)</span>
              <Input
                placeholder="Scan / ketik SKU"
                value={val(i, "sku")}
                onChange={(e) => setField(i.id, "sku", e.target.value)}
              />
            </label>
            <div className="space-y-1">
              <span className="block text-12 text-muted-foreground">Stiker RFID (opsional)</span>
              {val(i, "sku").trim().length >= 4 ? (
                <DraftRfid key={val(i, "sku").trim()} varian={[{ label: val(i, "size") || val(i, "name").slice(0, 24), sku: val(i, "sku").trim(), tags: 0 }]} cabang={cabang} />
              ) : (
                <p className="text-12 text-muted-foreground">Isi / scan SKU dulu, baru stiker bisa dipasang.</p>
              )}
            </div>
            <label className="block space-y-1">
              <span className="block text-12 text-muted-foreground">Total lolos QC ({i.unit ?? "pcs"})</span>
              <Input
                type="number"
                value={val(i, "qty")}
                onChange={(e) => setField(i.id, "qty", e.target.value)}
              />
            </label>
            <div className="space-y-1">
              <span className="block text-12 text-muted-foreground">Foto dokumentasi (wajib)</span>
              <input
                ref={(el) => { fileRefs.current[i.id] = el; }}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; onCapture(i.id, f); }}
              />
              <input
                ref={(el) => { galeriRefs.current[i.id] = el; }}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; onCapture(i.id, f); }}
              />
              <div className="flex items-center gap-3">
                <Button type="button" variant="outline" size="sm" onClick={() => fileRefs.current[i.id]?.click()}>
                  {photo[i.id] ? "Ganti foto" : "Ambil foto"}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => galeriRefs.current[i.id]?.click()}>
                  Dari galeri
                </Button>
                {photo[i.id] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`data:image/jpeg;base64,${photo[i.id]}`} alt="Foto QC" className="h-14 w-14 rounded object-cover" />
                ) : (
                  <span className="text-11 text-muted-foreground">Belum ada foto</span>
                )}
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <SubmitButton loading={!!pending} className="flex-1" disabled={pending} onClick={() => act(i, "STOCK")}>
                Loloskan ke Stok
              </SubmitButton>
              <SubmitButton loading={!!pending}
                variant="outline"
                className="flex-1"
                disabled={pending}
                onClick={() => act(i, "REJECTED")}
              >
                Tolak
              </SubmitButton>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

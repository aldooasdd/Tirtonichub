"use client";

// Pilih semua + tombol Hapus/Pulihkan untuk tabel Produk Accurate (checkbox name="id" di form yang sama).
export function PilihHapus({ form, balik }: { form: string; balik: boolean }) {
  const boxes = () => [...document.querySelectorAll<HTMLInputElement>(`input[name="id"][form="${form}"]`)];
  return (
    <span className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2 text-14">
        <input type="checkbox" onChange={(e) => boxes().forEach((b) => (b.checked = e.target.checked))} className="size-4" />
        Pilih semua
      </label>
      <button
        type="submit"
        form={form}
        onClick={(e) => {
          const n = boxes().filter((b) => b.checked).length;
          if (!n) { e.preventDefault(); alert("Centang barang dulu."); return; }
          if (!confirm(balik ? `Pulihkan ${n} barang?` : `Hapus ${n} barang dari Produk Accurate? Data di Accurate tidak berubah, bisa dipulihkan dari filter Dihapus.`)) e.preventDefault();
        }}
        className={`h-9 rounded-md px-3 text-14 font-medium ${balik ? "border" : "bg-destructive text-white"}`}
      >
        {balik ? "Pulihkan yang dipilih" : "Hapus yang dipilih"}
      </button>
    </span>
  );
}

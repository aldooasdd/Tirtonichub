"use client";

/** Centang/lepas semua checkbox name="sku" milik form `form` (checkbox di luar <form>, pakai atribut form=). */
export function CentangSemua({ form }: { form: string }) {
  return (
    <label className="flex items-center gap-2 px-1 text-14">
      <input
        type="checkbox"
        onChange={(e) => document.querySelectorAll<HTMLInputElement>(`input[name="sku"][form="${form}"]`).forEach((b) => (b.checked = e.target.checked))}
      />
      Centang semua
    </label>
  );
}

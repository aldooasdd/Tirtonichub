/** Penanda halaman Channel dibuka dengan akses Lihat (tombol ubah disembunyikan). */
export function ModeLihat({ on }: { on: boolean }) {
  return on ? <span className="ml-2 rounded-full bg-muted px-2 py-0.5 align-middle text-12 font-medium text-muted-foreground">Mode lihat</span> : null;
}

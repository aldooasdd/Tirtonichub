// Tipe & label rekrutmen (aman untuk client). Fetch ada di rekrutmen.ts.

export type SkorRingkas = {
  pct: number;
  lengkap: boolean; // semua isian sudah dinilai HR
  saran: string;
  tenis: { benar: number; total: number };
  gaya: number | null;
  isian: string[];
};
export type Pelamar = {
  id: string; posisi: string; nama: string; telepon: string; email: string; cabang: string;
  portofolio: string | null; pesan: string | null; status: string; catatan: string | null;
  createdAt: string; mulaiAt: string | null; selesaiAt: string | null;
  tesSelesai: boolean | null; skor: SkorRingkas | null; nilaiIsian: Record<string, number> | null;
  judul?: string | null; // judul lowongan (posisi baru yang dibuat HR)
};
export type Lowongan = {
  slug: string; jalur: string; judul: string; divisi: string; tipe: string; cabang: string[]; intro: string;
  tugas: string[]; syarat: string[]; plus: string[]; portofolio?: boolean; batas?: string; aktif: boolean; urut: number;
  kuota?: number | null; pelamar?: number; // kuota pelamar (null = tanpa batas), jumlah lamaran masuk
};
// Set soal assessment yang tersedia (soal masih di kode website).
export const JALUR_LABEL: Record<string, string> = { sales: "Sales", stringer: "Stringer", order: "Order Specialist", media: "Media / Content", finance: "Finance" };
export const CABANG_WEB = ["Jogja", "Solo", "Semarang"];
export type Rincian = {
  id: string; bagian: string; q: string; opsi: Record<string, string> | null; kunci: string | null; panduan: string | null;
  jawab: string | number | null; poin: number | null; max: number | null; isian: boolean; balik?: boolean;
};

export const POSISI_LABEL: Record<string, string> = { sales: "Sales Associate", stringer: "Stringer", order: "Order Specialist", media: "Content Creator", finance: "Finance Staff", talent: "Talent pool" };
export const STATUS_PELAMAR = ["BARU", "DISELEKSI", "INTERVIEW", "DITERIMA", "DITOLAK"] as const;

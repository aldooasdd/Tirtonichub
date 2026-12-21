import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Build lokal, .next di-commit (host cPanel OOM saat build). server.js (custom) sajikan .next.
  // App ini full ber-auth (baca cookies tiap request) → dinamis; Cache Components tak membantu.
  // UI Tirtonic Studio (statis di public/studio) disajikan di /studio; data lewat /api/studio.
  // Scan nota kirim file asli + strip JPEG resolusi tinggi (±2MB/halaman). Default 1MB terlalu kecil.
  experimental: {
    serverActions: { bodySizeLimit: "30mb" },
  },
  // CLIP (cari barang lewat foto) pakai binari native onnxruntime + sharp: jangan dibundel.
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node", "sharp"],
  async rewrites() {
    return {
      // portal.tirtonichub.com = portal affiliator: semua halaman (kecuali aset, /api, /_next) → /afiliasi/*. Halaman karyawan tak terjangkau dari host ini.
      beforeFiles: [
        { source: "/", has: [{ type: "host", value: "portal.tirtonichub.com" }], destination: "/afiliasi" },
        { source: "/:path((?!_next/|api/|afiliasi)[^.]*)", has: [{ type: "host", value: "portal.tirtonichub.com" }], destination: "/afiliasi/:path" },
      ],
      afterFiles: [{ source: "/studio", destination: "/studio/index.html" }],
      fallback: [],
    };
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

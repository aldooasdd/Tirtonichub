// Pesanan tirtonic.com (checkout web, bukan chat) lunas → kabar ke grup WA online order lewat WA Tirtonichub (GOWA).
// Pengganti node "Kirim WA Grup Offline Order" di n8n (Notifikasi WA Pesanan). Sekali per pesanan (PushLog), jalan saat sinkron pesanan web.
import { prisma } from "@/server/db";
import { gowaText, kirimFotoBarang } from "@/server/wa";
import { grup } from "./auto-label";
import { catatPesanGrup } from "./nota-online";
import type { GrupWeb } from "./website";

const MULAI = new Date("2026-12-10T07:40:00Z"); // pesanan lunas sebelum fitur aktif tidak dikabarkan
const rp = (n: number) => "Rp " + n.toLocaleString("id-ID");

export const teksGrupWeb = (o: GrupWeb) =>
  [
    "Mohon bantuannya untuk dapat mengisi data berikut:",
    "",
    `Invoice : ${o.sn}${o.preorder ? " (Pre-order)" : ""}`,
    "Order :",
    ...o.items.map((i) => `- ${i}`),
    `Total : ${rp(o.total)}`,
    ...(o.kupon ? [`Kupon : ${o.kupon}${o.diskon ? ` (-${rp(o.diskon)})` : ""}`] : []),
    `Metode bayar : ${o.payment || "-"}`,
    "",
    `Nama : ${o.nama}`,
    `Nomer : ${o.phone}`,
    `Alamat : ${o.address}`,
    `Catatan : ${o.note || "-"}`,
  ].join("\n");

export async function kabariGrupWeb(list: GrupWeb[]) {
  const baru = list.filter((o) => new Date(o.paidAt) >= MULAI);
  if (!baru.length) return;
  const to = await grup();
  if (!to) return;
  for (const o of baru) {
    const key = `webgrup:${o.sn}`;
    try {
      await prisma.pushLog.create({ data: { key } });
    } catch {
      continue; // sudah dikabarkan
    }
    const id = await gowaText(to, teksGrupWeb(o)).catch(() => null);
    if (!id) await prisma.pushLog.delete({ where: { key } }).catch(() => null); // ulang sinkron berikutnya
    else {
      await catatPesanGrup(id, "WEBSITE", o.sn); // reply nama cabang → nota di POS
      await kirimFotoBarang(to, o.foto, { platform: "WEBSITE", orderSn: o.sn });
    }
  }
}

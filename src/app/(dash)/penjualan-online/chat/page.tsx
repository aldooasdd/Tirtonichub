import { redirect } from "next/navigation";

/** Chat Pembeli pindah ke Inbox gabungan. */
export default function ChatPembeliPage() {
  redirect("/channel/inbox");
}

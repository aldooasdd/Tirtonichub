import { versiBuild } from "@/server/versi";

export const dynamic = "force-dynamic";
export function GET() {
  return new Response(versiBuild(), { headers: { "cache-control": "no-store" } });
}

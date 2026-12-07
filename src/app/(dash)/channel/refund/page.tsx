import { requireMenu } from "@/server/auth/akses";
import { isSuperRole } from "@/lib/roles";
import { webRefund, type WebOrder, type WebRefund } from "@/server/refund-web";
import { RefundClient } from "@/components/channel/refund-client";

export const dynamic = "force-dynamic";

export default async function RefundWebPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const ctx = await requireMenu("refund", "view");
  const { q = "" } = await searchParams;
  let refunds: WebRefund[] = [];
  let orders: (WebOrder & { refund: { status: string } | null })[] = [];
  let error: string | null = null;
  try {
    [refunds, orders] = await Promise.all([
      webRefund<{ refunds: WebRefund[] }>().then((r) => r.refunds),
      q.trim() ? webRefund<{ orders: typeof orders }>({ query: { q: q.trim() } }).then((r) => r.orders) : Promise.resolve([]),
    ]);
  } catch (e) {
    error = (e as Error).message;
  }
  return <RefundClient refunds={refunds} orders={orders} q={q} bos={ctx.allRoles.some(isSuperRole)} error={error} />;
}

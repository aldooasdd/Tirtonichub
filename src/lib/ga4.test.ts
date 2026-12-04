import { test } from "node:test";
import assert from "node:assert/strict";
import { payloadGa4 } from "./ga4";

test("payload purchase GA4", () => {
  const base = { sn: "TIRT-261204-0001", value: 3_250_000, shipping: 20_000, paidAt: "2026-12-04T03:00:00.000Z", sessionId: null, items: [{ item_id: "p1", item_name: "Pure Aero 98", price: 3_250_000, quantity: 1 }] };
  const a = payloadGa4({ ...base, clientId: "123.456" });
  assert.equal(a.client_id, "123.456");
  assert.equal(a.timestamp_micros, Date.parse(base.paidAt) * 1000);
  assert.deepEqual(a.events[0].params, { transaction_id: base.sn, value: 3_250_000, currency: "IDR", shipping: 20_000, items: base.items, engagement_time_msec: 1 });
  const b = payloadGa4({ ...base, clientId: null, sessionId: "1733300000" });
  assert.equal(b.client_id, "hub.TIRT-261204-0001");
  assert.equal((b.events[0].params as { session_id?: string }).session_id, "1733300000");
});

import "server-only";
import { sql } from "./db";
import { pivotSizes } from "./pivot";
import type { GridRow } from "@/components/EntryGrid";

/** Order lines -> entry-grid rows (one per design colour + category). */
export async function orderGridRows(orderId: number, withRate: boolean): Promise<GridRow[]> {
  const lines = await sql`SELECT ol.variant_id, ol.category_id, ol.size, ol.qty, ol.rate, vi.code, c.name AS category
                          FROM order_lines ol JOIN variant_info vi ON vi.id = ol.variant_id JOIN categories c ON c.id = ol.category_id
                          WHERE ol.order_id = ${orderId} ORDER BY ol.id`;
  return pivotSizes(lines as any[]).map(({ first, sizes }) => {
    const r: GridRow = { code: first.code, category: first.category };
    for (const [s, q] of Object.entries(sizes)) r["s" + s] = String(q);
    if (withRate) r.rate = String(first.rate ?? "");
    return r;
  });
}

export function orderState(o: { status: string; pending: number; dispatched: number; ready: number }) {
  if (o.status === "cancelled") return "Cancelled";
  if (o.pending === 0) return "Completed";
  if (o.ready > 0 && o.ready >= o.pending) return "Ready";
  if (o.dispatched > 0) return "Part dispatched";
  if (o.ready > 0) return "Part ready";
  return "Pending";
}

export const ORDER_TONES = {
  Cancelled: "gray",
  Completed: "green",
  Ready: "blue",
  "Part ready": "blue",
  "Part dispatched": "violet",
  Pending: "amber",
} as const;

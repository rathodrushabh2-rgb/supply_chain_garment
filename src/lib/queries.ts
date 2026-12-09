import "server-only";
import { sql } from "./db";

/** Per customer: pieces ordered / dispatched / pending / ready, and money billed / paid / balance. */
export async function customerSummary(customerId?: number) {
  return sql`
    SELECT c.id, c.name, c.city, c.phone, c.active,
           coalesce(o.orders, 0)::int AS orders,
           coalesce(o.ordered, 0)::int AS ordered, coalesce(o.dispatched, 0)::int AS dispatched,
           coalesce(o.pending, 0)::int AS pending, coalesce(o.ready, 0)::int AS ready,
           coalesce(o.pending_value, 0) AS pending_value,
           coalesce(b.billed, 0) AS billed, coalesce(p.paid, 0) AS paid,
           coalesce(b.billed, 0) - coalesce(p.paid, 0) AS balance,
           b.last_dispatch
    FROM customers c
    LEFT JOIN (
      SELECT customer_id, count(DISTINCT order_id) FILTER (WHERE order_status = 'open') AS orders,
             sum(CASE WHEN order_status = 'open' THEN qty ELSE dispatched END) AS ordered,
             sum(dispatched) AS dispatched, sum(pending) AS pending, sum(ready) AS ready,
             sum(pending * rate) AS pending_value
      FROM line_status GROUP BY 1
    ) o ON o.customer_id = c.id
    LEFT JOIN (SELECT customer_id, sum(total) AS billed, max(dispatch_date) AS last_dispatch FROM dispatches GROUP BY 1) b ON b.customer_id = c.id
    LEFT JOIN (SELECT customer_id, sum(amount) AS paid FROM payments GROUP BY 1) p ON p.customer_id = c.id
    WHERE (${customerId ?? null}::int IS NULL OR c.id = ${customerId ?? null}::int)
    ORDER BY c.name`;
}

/**
 * Per design colour + category: customer demand against everything in the pipeline.
 * pending = still to dispatch; ready = reserved & waiting for dispatch; to_make = not yet reserved;
 * free = unreserved finished stock; at_tailor = with tailors; to_issue = cloth planned but not yet given to a tailor.
 */
export async function itemPipeline() {
  return sql`
    WITH dem AS (
      SELECT variant_id, category_id,
             sum(CASE WHEN order_status = 'open' THEN qty ELSE dispatched END)::int AS ordered,
             sum(dispatched)::int AS dispatched, sum(pending)::int AS pending,
             sum(ready)::int AS ready, sum(to_make)::int AS to_make,
             count(DISTINCT customer_id) FILTER (WHERE pending > 0)::int AS customers
      FROM line_status GROUP BY 1, 2
    ), st AS (
      SELECT variant_id, category_id, sum(free)::int AS free FROM item_stock GROUP BY 1, 2
    ), tl AS (
      SELECT variant_id, category_id, sum(pending)::int AS at_tailor FROM stitch_status GROUP BY 1, 2
    ), cl AS (
      SELECT variant_id, category_id,
             sum(to_issue) FILTER (WHERE status = 'received')::int AS ready_to_stitch,
             sum(to_issue) FILTER (WHERE status IN ('ordered', 'at_designer'))::int AS in_cloth
      FROM cloth_line_status GROUP BY 1, 2
    ), keys AS (
      SELECT variant_id, category_id FROM dem UNION SELECT variant_id, category_id FROM st
      UNION SELECT variant_id, category_id FROM tl UNION SELECT variant_id, category_id FROM cl
    )
    SELECT k.variant_id, k.category_id, v.code, v.design_id, v.design_no, v.variant_no, v.colour, c.name AS category,
           coalesce(dem.ordered, 0) AS ordered, coalesce(dem.dispatched, 0) AS dispatched,
           coalesce(dem.pending, 0) AS pending, coalesce(dem.ready, 0) AS ready, coalesce(dem.to_make, 0) AS to_make,
           coalesce(dem.customers, 0) AS customers,
           coalesce(st.free, 0) AS free, coalesce(tl.at_tailor, 0) AS at_tailor,
           coalesce(cl.ready_to_stitch, 0) AS ready_to_stitch, coalesce(cl.in_cloth, 0) AS in_cloth,
           coalesce(p.supply, 0) AS supply, coalesce(p.short, 0) AS short
    FROM keys k
    JOIN variant_info v ON v.id = k.variant_id
    JOIN categories c ON c.id = k.category_id
    LEFT JOIN dem ON dem.variant_id = k.variant_id AND dem.category_id = k.category_id
    LEFT JOIN st ON st.variant_id = k.variant_id AND st.category_id = k.category_id
    LEFT JOIN tl ON tl.variant_id = k.variant_id AND tl.category_id = k.category_id
    LEFT JOIN cl ON cl.variant_id = k.variant_id AND cl.category_id = k.category_id
    LEFT JOIN item_plan p ON p.variant_id = k.variant_id AND p.category_id = k.category_id
    ORDER BY v.design_no DESC, v.variant_no, c.sort`;
}

export const statusLabel: Record<string, string> = {
  ordered: "With cloth vendor",
  at_designer: "At designer",
  received: "Ready to stitch",
  cancelled: "Cancelled",
  open: "Open",
  closed: "Closed",
};

export type StitchNeed = { key: string; variantId: number; categoryId: number; designId: number; code: string; colour: string | null; category: string; sizes: Record<number, number>; total: number; customers: string };

/**
 * Size-wise pieces still to stitch for customer orders:
 * pending (not yet reserved) orders − free stock − pieces already with tailors.
 * excludeSlip leaves one slip out of "with tailors" (used while editing that slip).
 */
export async function stitchNeeds(excludeSlip: number | null = null): Promise<StitchNeed[]> {
  const who = await waitingCustomers();
  const rows = await sql`
    WITH need AS (SELECT variant_id, category_id, size, sum(to_make)::int AS q FROM line_status GROUP BY 1, 2, 3 HAVING sum(to_make) > 0),
         fr AS (SELECT variant_id, category_id, size, free FROM item_stock),
         tl AS (SELECT variant_id, category_id, size, sum(pending)::int AS q FROM stitch_status
                WHERE stitch_order_id IS DISTINCT FROM ${excludeSlip}::int GROUP BY 1, 2, 3)
    SELECT n.variant_id, n.category_id, n.size, (n.q - greatest(coalesce(fr.free, 0), 0) - coalesce(tl.q, 0))::int AS qty,
           vi.code, vi.colour, vi.design_id, c.name AS category
    FROM need n LEFT JOIN fr USING (variant_id, category_id, size) LEFT JOIN tl USING (variant_id, category_id, size)
    JOIN variant_info vi ON vi.id = n.variant_id JOIN categories c ON c.id = n.category_id
    WHERE n.q - greatest(coalesce(fr.free, 0), 0) - coalesce(tl.q, 0) > 0
    ORDER BY vi.design_no DESC, vi.variant_no, c.sort, n.size`;
  const map = new Map<string, StitchNeed>();
  for (const r of rows) {
    const key = `${r.variant_id}:${r.category_id}`;
    let e = map.get(key);
    if (!e) {
      e = { key, variantId: r.variant_id, categoryId: r.category_id, designId: r.design_id, code: r.code, colour: r.colour, category: r.category, sizes: {}, total: 0, customers: who[key] ?? "" };
      map.set(key, e);
    }
    e.sizes[r.size] = Number(r.qty);
    e.total += Number(r.qty);
  }
  return [...map.values()];
}

/** "variantId:categoryId" -> customers still waiting for pieces, oldest order first ("Jinesh 4 · Rushabh 2"). */
export async function waitingCustomers(): Promise<Record<string, string>> {
  const rows = await sql`
    SELECT ls.variant_id || ':' || ls.category_id AS key, cu.name, sum(ls.to_make)::int AS q, min(ls.order_date) AS first
    FROM line_status ls JOIN customers cu ON cu.id = ls.customer_id
    WHERE ls.to_make > 0 GROUP BY 1, cu.name ORDER BY 1, first, cu.name`;
  const out: Record<string, string> = {};
  for (const r of rows) out[r.key] = (out[r.key] ? out[r.key] + " · " : "") + `${r.name} ${r.q}`;
  return out;
}

export type Cover = { key: string; code: string; colour: string | null; category: string; pending: number; short: number; customers: string };

/** Per design colour + category: pieces pending on customer orders and how many are not yet covered by any cloth. */
export async function clothCover(): Promise<Cover[]> {
  const [rows, who] = await Promise.all([
    sql`SELECT p.variant_id || ':' || p.category_id AS key, vi.code, vi.colour, c.name AS category, p.pending, p.short
        FROM item_plan p JOIN variant_info vi ON vi.id = p.variant_id JOIN categories c ON c.id = p.category_id
        WHERE p.pending > 0 ORDER BY vi.design_no DESC, vi.variant_no, c.sort`,
    waitingCustomers(),
  ]);
  return rows.map((r) => ({ key: r.key, code: r.code, colour: r.colour, category: r.category, pending: Number(r.pending), short: Number(r.short), customers: who[r.key] ?? "" }));
}

import "server-only";
import { sql } from "./db";
import { pivotSizes } from "./pivot";
import type { GridRow } from "@/components/EntryGrid";

export type ClothOpt = { id: number; label: string; left: Record<string, number>; items: { key: string; code: string; category: string }[] };

/** Cloth orders that still have pieces to give to a tailor (plus the given one). */
export async function clothOptions(include?: number | null) {
  const rows = await sql`
    SELECT co.id, co.order_no, co.status, cv.name AS vendor, co.fabric, cl.variant_id, cl.category_id, cl.to_issue, vi.code, (SELECT name FROM categories WHERE id = cl.category_id) AS category
    FROM cloth_orders co JOIN vendors cv ON cv.id = co.cloth_vendor_id
    JOIN cloth_line_status cl ON cl.cloth_order_id = co.id JOIN variant_info vi ON vi.id = cl.variant_id
    WHERE co.status <> 'cancelled' AND (cl.to_issue > 0 OR co.id = ${include ?? 0})
    ORDER BY co.status = 'received' DESC, co.order_date DESC`;
  const map = new Map<number, ClothOpt>();
  for (const r of rows) {
    let e = map.get(r.id);
    if (!e) {
      const st = r.status === "received" ? "ready" : r.status === "at_designer" ? "at designer" : "ordered";
      map.set(r.id, (e = { id: r.id, label: `${r.order_no} · ${r.vendor}${r.fabric ? " · " + r.fabric : ""} (${st}) — `, left: {}, items: [] }));
    }
    e.left[`${r.variant_id}:${r.category_id}`] = r.to_issue;
    e.items.push({ key: `${r.variant_id}:${r.category_id}`, code: r.code, category: r.category });
  }
  for (const [id, e] of map) {
    const codes = rows.filter((r) => r.id === id).map((r) => `${r.code} ×${r.to_issue}`);
    e.label += codes.join(", ");
  }
  return [...map.values()];
}

/** Size rows for a slip: issued qty (edit) or still pending (receive). */
export async function slipGridRows(id: number, which: "issued" | "pending"): Promise<GridRow[]> {
  const lines = await sql`SELECT ss.*, vi.code, c.name AS category FROM stitch_status ss JOIN variant_info vi ON vi.id = ss.variant_id
                          JOIN categories c ON c.id = ss.category_id WHERE ss.stitch_order_id = ${id}
                          ORDER BY vi.design_no, vi.variant_no, c.sort, ss.size`;
  return pivotSizes(lines.filter((l) => l[which] > 0) as any[], which).map(({ first, sizes }) => {
    const r: GridRow = { code: first.code, category: first.category };
    for (const [s, q] of Object.entries(sizes)) if (q) r["s" + s] = String(q);
    return r;
  });
}

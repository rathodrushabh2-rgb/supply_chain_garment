"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { auditQuery, autoAssignQuery, nextNo, sql } from "@/lib/db";
import type { ImportRow } from "@/lib/importParse";
import { isSize } from "@/lib/sizes";
import { validDate } from "@/lib/validate";

type Result = { error?: string; ok?: string; orders?: number };

/** Creates missing customers / designs / colours, then one pending order per party (and sheet order no). */
export async function importOrders(payload: { categoryId: number; date: string; rows: ImportRow[]; useRates: boolean }): Promise<Result> {
  const me = await requireAdmin();
  const { categoryId, rows } = payload;
  if (!validDate(payload.date)) return { error: "Choose the order date." };
  if (!Number.isInteger(categoryId)) return { error: "Choose the category." };
  if (!Array.isArray(rows) || !rows.length) return { error: "Nothing to import." };
  if (rows.length > 20000) return { error: "Too many rows at once — split the sheet." };
  for (const r of rows) {
    if (!r.party || !Number.isInteger(r.design) || !Number.isInteger(r.variant) || r.design < 1 || r.variant < 1) return { error: `Sheet row ${r.sheetRow}: incomplete.` };
    for (const [s, q] of Object.entries(r.sizes)) if (!isSize(Number(s)) || !Number.isInteger(q) || q < 1) return { error: `Sheet row ${r.sheetRow}: bad size quantity.` };
  }

  // 1. Customers and designs (safe to repeat).
  const parties = [...new Set(rows.map((r) => r.party.trim()))];
  await sql`INSERT INTO customers (name) SELECT DISTINCT ON (lower(x)) x FROM unnest(${parties}::text[]) AS x
            ON CONFLICT (lower(name)) DO NOTHING`;
  const designNos = [...new Set(rows.map((r) => r.design))];
  await sql`INSERT INTO designs (design_no, category_id, created_by) SELECT x, ${categoryId}, ${me.id} FROM unnest(${designNos}::int[]) AS x
            ON CONFLICT (design_no) DO NOTHING`;
  const variants = [...new Map(rows.map((r) => [`${r.design}/${r.variant}`, { d: r.design, v: r.variant, c: r.colour }])).values()];
  await sql`INSERT INTO design_variants (design_id, variant_no, colour)
            SELECT d.id, x.v, x.c FROM jsonb_to_recordset(${JSON.stringify(variants)}::jsonb) AS x(d int, v int, c text) JOIN designs d ON d.design_no = x.d
            ON CONFLICT (design_id, variant_no) DO UPDATE SET colour = coalesce(design_variants.colour, EXCLUDED.colour)`;

  const [custs, vars] = await Promise.all([
    sql`SELECT id, lower(name) AS k FROM customers WHERE lower(name) = ANY(${parties.map((p) => p.toLowerCase())}::text[])`,
    sql`SELECT id, code FROM variant_info WHERE design_no = ANY(${designNos}::int[])`,
  ]);
  const custId = new Map(custs.map((c) => [c.k, c.id]));
  const varId = new Map(vars.map((v) => [v.code, v.id]));

  // 2. Group into orders.
  const groups = new Map<string, { customer: number; date: string; sheetNo: string | null; lines: Map<string, { v: number; s: number; q: number; r: number }> }>();
  for (const r of rows) {
    const cid = custId.get(r.party.trim().toLowerCase());
    const vid = varId.get(`${r.design}/${r.variant}`);
    if (!cid || !vid) return { error: `Sheet row ${r.sheetRow}: could not match customer or design.` };
    const date = r.date && validDate(r.date) ? r.date : payload.date;
    const k = `${cid}|${r.orderNo ?? ""}|${date}`;
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { customer: cid, date, sheetNo: r.orderNo, lines: new Map() }));
    for (const [s, q] of Object.entries(r.sizes)) {
      const lk = `${vid}:${s}`;
      const e = g.lines.get(lk);
      if (e) e.q += q;
      else g.lines.set(lk, { v: vid, s: Number(s), q, r: payload.useRates && r.rate ? r.rate : 0 });
    }
  }

  // 3. Insert orders and lines in one go.
  let no = Number(await nextNo("customer_orders"));
  const [{ first }] = await sql`SELECT nextval(pg_get_serial_sequence('customer_orders', 'id'))::int AS first`;
  // Reserve enough ids.
  await sql.query(`SELECT setval(pg_get_serial_sequence('customer_orders', 'id'), $1::int)`, [first + groups.size]);
  const orders: any[] = [];
  const lines: any[] = [];
  let id = first;
  for (const g of groups.values()) {
    orders.push({ id, no: String(no++), c: g.customer, d: g.date, n: g.sheetNo ? `Imported · sheet order ${g.sheetNo}` : "Imported from Excel" });
    for (const l of g.lines.values()) lines.push({ o: id, v: l.v, s: l.s, q: l.q, r: l.r });
    id++;
  }
  await sql.transaction([
    sql`INSERT INTO customer_orders (id, order_no, customer_id, order_date, notes, created_by)
        SELECT x.id, x.no, x.c, x.d, x.n, ${me.id} FROM jsonb_to_recordset(${JSON.stringify(orders)}::jsonb) AS x(id int, no text, c int, d date, n text)`,
    sql`INSERT INTO order_lines (order_id, variant_id, category_id, size, qty, rate)
        SELECT x.o, x.v, ${categoryId}, x.s, x.q, x.r FROM jsonb_to_recordset(${JSON.stringify(lines)}::jsonb) AS x(o int, v int, s int, q int, r numeric)`,
    autoAssignQuery(),
    auditQuery(me.id, "import_orders", "order", null, { orders: orders.length, lines: lines.length }),
  ]);
  revalidatePath("/orders");
  const pcs = lines.reduce((t, l) => t + l.q, 0);
  return { ok: `Imported ${orders.length} orders (${pcs} pcs) for ${parties.length} parties and ${variants.length} design colours.`, orders: orders.length };
}

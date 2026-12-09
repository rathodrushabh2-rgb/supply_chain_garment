"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/components/ActionForm";
import { requireAdmin, requireUser } from "@/lib/auth";
import { auditQuery, autoAssignQuery, nextId, nextNo, sql, type Query } from "@/lib/db";
import { resolveGrid } from "@/lib/grid";
import { dbError, formInt, formStr, validDate } from "@/lib/validate";

/** Finds a customer by id or exact name, or adds a new one with that name. */
async function customerFrom(fd: FormData): Promise<{ id: number; isNew: boolean } | string> {
  const id = formInt(fd.get("customer_id"));
  if (id) return { id, isNew: false };
  const name = formStr(fd.get("customer"));
  if (!name) return "Choose the customer.";
  const found = await sql`SELECT id FROM customers WHERE lower(name) = lower(${name})`;
  if (found.length) return { id: found[0].id, isNew: false };
  const [r] = await sql`INSERT INTO customers (name) VALUES (${name}) ON CONFLICT (lower(name)) DO UPDATE SET name = customers.name RETURNING id`;
  return { id: r.id, isNew: true };
}

export async function saveOrder(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser();
  const admin = me.role === "admin";
  const id = formInt(fd.get("id"));
  const orderDate = formStr(fd.get("order_date"));
  if (!validDate(orderDate)) return { error: "Enter the order date." };
  const notes = formStr(fd.get("notes"));

  const grid = await resolveGrid(String(fd.get("rows") ?? "[]"), { withRate: true });
  if (typeof grid === "string") return { error: grid };
  if (!grid.lines.length) return { error: "Enter at least one design with a size quantity." };

  const cust = await customerFrom(fd);
  if (typeof cust === "string") return { error: cust };

  // Rates: admin types them (blank = design rate). Staff never set rates: existing lines keep theirs, new ones get the design rate.
  const old = id
    ? await sql`SELECT ls.*, vi.code, (SELECT name FROM categories WHERE id = ls.category_id) AS category
                FROM line_status ls JOIN variant_info vi ON vi.id = ls.variant_id WHERE ls.order_id = ${id}`
    : [];
  const oldKey = new Map(old.map((l) => [`${l.variant_id}:${l.category_id}:${l.size}`, l]));
  const lines = grid.lines.map((l) => {
    const prev = oldKey.get(`${l.variant_id}:${l.category_id}:${l.size}`);
    const rate = admin ? (l.rate ?? grid.designRate(l) ?? 0) : (prev?.rate ?? grid.designRate(l) ?? 0);
    return { ...l, rate };
  });

  // An edit may not go below what is already reserved / dispatched.
  const newKey = new Map(lines.map((l) => [`${l.variant_id}:${l.category_id}:${l.size}`, l]));
  for (const o of old) {
    const n = newKey.get(`${o.variant_id}:${o.category_id}:${o.size}`);
    const floor = Math.max(o.allocated, o.dispatched);
    if ((n?.qty ?? 0) < floor) {
      return { error: `${o.code} ${o.category} size ${o.size}: ${floor} pcs are already ready to send or dispatched, so the quantity cannot be less than ${floor}.` };
    }
  }

  const orderId = id ?? (await nextId("customer_orders"));
  const orderNo = formStr(fd.get("order_no")) ?? (await nextNo("customer_orders"));
  const json = JSON.stringify(lines.map((l) => ({ v: l.variant_id, c: l.category_id, s: l.size, q: l.qty, r: l.rate })));
  const qs: Query[] = [];
  if (id) {
    const [o] = await sql`SELECT status FROM customer_orders WHERE id = ${id}`;
    if (!o) return { error: "Order not found." };
    if (o.status === "cancelled") return { error: "This order is cancelled." };
    qs.push(sql`UPDATE customer_orders SET order_no = ${orderNo}, customer_id = ${cust.id}, order_date = ${orderDate}, notes = ${notes} WHERE id = ${id}`);
    qs.push(sql`DELETE FROM order_lines ol WHERE ol.order_id = ${id} AND NOT EXISTS (
                  SELECT 1 FROM jsonb_to_recordset(${json}::jsonb) AS x(v int, c int, s int, q int, r numeric)
                  WHERE x.v = ol.variant_id AND x.c = ol.category_id AND x.s = ol.size)`);
  } else {
    qs.push(sql`INSERT INTO customer_orders (id, order_no, customer_id, order_date, notes, created_by)
                VALUES (${orderId}, ${orderNo}, ${cust.id}, ${orderDate}, ${notes}, ${me.id})`);
  }
  qs.push(sql`INSERT INTO order_lines (order_id, variant_id, category_id, size, qty, rate)
              SELECT ${orderId}, x.v, x.c, x.s, x.q, x.r FROM jsonb_to_recordset(${json}::jsonb) AS x(v int, c int, s int, q int, r numeric)
              ON CONFLICT (order_id, variant_id, category_id, size) DO UPDATE SET qty = EXCLUDED.qty, rate = EXCLUDED.rate`);
  // Pieces already in stock go to this order straight away.
  qs.push(autoAssignQuery());
  qs.push(auditQuery(me.id, id ? "edit_order" : "add_order", "order", orderId, { orderNo, customer: cust.id, pcs: grid.total, newCustomer: cust.isNew }));
  try {
    await sql.transaction(qs);
  } catch (e) {
    return { error: dbError(e, `Order number ${orderNo} is already used.`) };
  }
  revalidatePath("/orders");
  if (fd.get("next") === "new") redirect(`/orders/new?saved=${encodeURIComponent(orderNo)}&id=${orderId}`);
  redirect(`/orders/${orderId}`);
}

export async function cancelOrder(id: number) {
  const me = await requireAdmin();
  // Reserved pieces go back to free stock; dispatched pieces stay on record.
  await sql.transaction([
    sql`UPDATE order_lines ol SET allocated = coalesce((SELECT sum(qty) FROM dispatch_lines d WHERE d.order_line_id = ol.id), 0) WHERE ol.order_id = ${id}`,
    sql`UPDATE customer_orders SET status = 'cancelled' WHERE id = ${id}`,
    autoAssignQuery(), // freed pieces go to the next waiting order
    auditQuery(me.id, "cancel_order", "order", id),
  ]);
  revalidatePath(`/orders/${id}`);
}

export async function reopenOrder(id: number) {
  const me = await requireAdmin();
  await sql.transaction([sql`UPDATE customer_orders SET status = 'open' WHERE id = ${id}`, autoAssignQuery(), auditQuery(me.id, "reopen_order", "order", id)]);
  revalidatePath(`/orders/${id}`);
}

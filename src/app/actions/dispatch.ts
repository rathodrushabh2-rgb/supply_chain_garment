"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/components/ActionForm";
import { requireAdmin, requireUser } from "@/lib/auth";
import { auditQuery, nextId, nextNo, sql } from "@/lib/db";
import { dbError, formInt, formNum, formStr, validDate } from "@/lib/validate";

type Move = { id: number; q: number };

function parseMoves(json: string): Move[] | string {
  try {
    const raw = JSON.parse(json);
    if (!Array.isArray(raw)) throw new Error();
    const out = raw.map((m: any) => ({ id: Number(m.id), q: Number(m.q) })).filter((m) => m.q !== 0);
    if (out.some((m) => !Number.isInteger(m.id) || !Number.isInteger(m.q))) throw new Error();
    return out;
  } catch {
    return "Could not read the quantities.";
  }
}

/** Reserve free stock for order lines (q > 0) or release reserved pieces back to stock (q < 0). */
export async function allocate(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser();
  const moves = parseMoves(String(fd.get("moves") ?? "[]"));
  if (typeof moves === "string") return { error: moves };
  if (!moves.length) return { error: "Enter how many pieces to reserve." };
  const json = JSON.stringify(moves);
  try {
    await sql.transaction([
      sql`SELECT scm_assert(NOT EXISTS (
            SELECT 1 FROM jsonb_to_recordset(${json}::jsonb) AS x(id int, q int) LEFT JOIN line_status ls ON ls.id = x.id
            WHERE ls.id IS NULL OR ls.order_status <> 'open' OR (x.q > 0 AND x.q > ls.qty - ls.allocated) OR (x.q < 0 AND -x.q > ls.ready)
          ), 'Some quantities are more than what is still needed (or reserved). Refresh the page and try again.')`,
      sql`UPDATE order_lines ol SET allocated = ol.allocated + x.q FROM jsonb_to_recordset(${json}::jsonb) AS x(id int, q int) WHERE ol.id = x.id`,
      sql`SELECT scm_assert(NOT EXISTS (
            SELECT 1 FROM item_stock s JOIN order_lines ol ON ol.variant_id = s.variant_id AND ol.category_id = s.category_id AND ol.size = s.size
            JOIN jsonb_to_recordset(${json}::jsonb) AS x(id int, q int) ON x.id = ol.id WHERE s.free < 0
          ), 'Not enough free stock for some sizes. Refresh the page and try again.')`,
      auditQuery(me.id, "allocate", "order_line", null, { moves }),
    ]);
  } catch (e) {
    return { error: dbError(e) };
  }
  revalidatePath("/allocate");
  const reserved = moves.filter((m) => m.q > 0).reduce((t, m) => t + m.q, 0);
  const released = -moves.filter((m) => m.q < 0).reduce((t, m) => t + m.q, 0);
  return { ok: [reserved && `${reserved} pcs reserved (dispatch pending)`, released && `${released} pcs released to stock`].filter(Boolean).join(" · ") + "." };
}

export async function saveDispatch(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser();
  const customerId = formInt(fd.get("customer_id"));
  if (!customerId) return { error: "Choose the customer." };
  const date = formStr(fd.get("dispatch_date"));
  if (!validDate(date)) return { error: "Enter the dispatch date." };
  const moves = parseMoves(String(fd.get("moves") ?? "[]"));
  if (typeof moves === "string") return { error: moves };
  if (!moves.length) return { error: "Enter the pieces being sent." };
  if (moves.some((m) => m.q < 0)) return { error: "Quantities cannot be negative." };
  const billNo = formStr(fd.get("bill_no")) ?? (await nextNo("dispatches"));
  const did = await nextId("dispatches");
  const json = JSON.stringify(moves);
  try {
    await sql.transaction([
      sql`SELECT scm_assert(NOT EXISTS (
            SELECT 1 FROM jsonb_to_recordset(${json}::jsonb) AS x(id int, q int) LEFT JOIN line_status ls ON ls.id = x.id
            WHERE ls.id IS NULL OR ls.customer_id <> ${customerId} OR x.q > ls.ready
          ), 'Some quantities are more than what is ready for this customer. Refresh and try again.')`,
      sql`INSERT INTO dispatches (id, bill_no, customer_id, dispatch_date, transport, lr_no, notes, created_by)
          VALUES (${did}, ${billNo}, ${customerId}, ${date}, ${formStr(fd.get("transport"))}, ${formStr(fd.get("lr_no"))}, ${formStr(fd.get("notes"))}, ${me.id})`,
      sql`INSERT INTO dispatch_lines (dispatch_id, order_line_id, qty, rate, amount)
          SELECT ${did}, ol.id, x.q, ol.rate, x.q * ol.rate FROM jsonb_to_recordset(${json}::jsonb) AS x(id int, q int) JOIN order_lines ol ON ol.id = x.id`,
      sql`UPDATE dispatches SET total = (SELECT coalesce(sum(amount), 0) FROM dispatch_lines WHERE dispatch_id = ${did}) WHERE id = ${did}`,
      auditQuery(me.id, "dispatch", "dispatch", did, { billNo, pcs: moves.reduce((t, m) => t + m.q, 0) }),
    ]);
  } catch (e) {
    return { error: dbError(e, `Bill number ${billNo} is already used.`) };
  }
  revalidatePath("/dispatch");
  redirect(`/dispatch/${did}`);
}

/** Undo a dispatch: the pieces go back to "ready to dispatch" for the same orders. */
export async function deleteDispatch(id: number): Promise<string | void> {
  const me = await requireAdmin();
  await sql.transaction([sql`DELETE FROM dispatches WHERE id = ${id}`, auditQuery(me.id, "delete_dispatch", "dispatch", id)]);
  revalidatePath("/dispatch");
  redirect("/dispatch");
}

export async function updateDispatchInfo(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser();
  const id = formInt(fd.get("id"))!;
  const date = formStr(fd.get("dispatch_date"));
  if (!validDate(date)) return { error: "Enter the date." };
  try {
    await sql`UPDATE dispatches SET bill_no = ${formStr(fd.get("bill_no")) ?? String(id)}, dispatch_date = ${date}, transport = ${formStr(fd.get("transport"))},
              lr_no = ${formStr(fd.get("lr_no"))}, notes = ${formStr(fd.get("notes"))} WHERE id = ${id}`;
    await auditQuery(me.id, "edit_dispatch", "dispatch", id);
  } catch (e) {
    return { error: dbError(e, "This bill number is already used.") };
  }
  revalidatePath(`/dispatch/${id}`);
  return { ok: "Saved." };
}

// ---------- Payments (admin) ----------

export async function savePayment(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireAdmin();
  const customerId = formInt(fd.get("customer_id"));
  if (!customerId) return { error: "Choose the customer." };
  const amount = formNum(fd.get("amount"));
  if (!amount) return { error: "Enter the amount." };
  const date = formStr(fd.get("pay_date"));
  if (!validDate(date)) return { error: "Enter the date." };
  const [r] = await sql`INSERT INTO payments (customer_id, pay_date, amount, mode, ref, note, created_by)
                        VALUES (${customerId}, ${date}, ${amount}, ${formStr(fd.get("mode"))}, ${formStr(fd.get("ref"))}, ${formStr(fd.get("note"))}, ${me.id}) RETURNING id`;
  await auditQuery(me.id, "payment", "customer", customerId, { payment: r.id, amount });
  revalidatePath("/payments");
  revalidatePath(`/customers/${customerId}`);
  return { ok: `Payment of ₹${amount.toLocaleString("en-IN")} saved.` };
}

export async function deletePayment(id: number): Promise<string | void> {
  const me = await requireAdmin();
  const [r] = await sql`DELETE FROM payments WHERE id = ${id} RETURNING customer_id, amount`;
  if (r) await auditQuery(me.id, "delete_payment", "customer", r.customer_id, { payment: id, amount: r.amount });
  revalidatePath("/payments");
  if (r) revalidatePath(`/customers/${r.customer_id}`);
}

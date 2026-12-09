"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/components/ActionForm";
import { requireAdmin, requireUser } from "@/lib/auth";
import { addDaysSkipSundays } from "@/lib/dates";
import { auditQuery, autoAssignQuery, nextId, nextNo, sql, type Query } from "@/lib/db";
import { parseRows, resolveGrid } from "@/lib/grid";
import { normCode } from "@/lib/sizes";
import { dbError, formInt, formNum, formStr, validDate } from "@/lib/validate";

/** Vendor by id, else by name (added if new). */
async function vendorFrom(fd: FormData, field: string, kind: "cloth" | "design" | "tailor", required: boolean): Promise<number | null | string> {
  const id = formInt(fd.get(field + "_id"));
  if (id) return id;
  const name = formStr(fd.get(field));
  if (!name) return required ? `Choose the ${kind === "tailor" ? "tailor" : kind + " vendor"}.` : null;
  const [r] = await sql`INSERT INTO vendors (kind, name) VALUES (${kind}, ${name})
                        ON CONFLICT (kind, lower(name)) DO UPDATE SET name = vendors.name RETURNING id`;
  return r.id;
}

// ---------- Cloth orders ----------

async function clothLines(json: string) {
  const rows = parseRows(json);
  if (typeof rows === "string") return rows;
  const [variants, cats] = await Promise.all([sql`SELECT id, code FROM variant_info`, sql`SELECT id, name FROM categories`]);
  const byCode = new Map(variants.map((v) => [v.code, v.id]));
  const merged = new Map<string, { v: number; c: number; m: number; p: number }>();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const code = String(r.code ?? "").trim();
    const cat = String(r.category ?? "").trim().toLowerCase();
    const m = formNum(r.meters) ?? 0;
    const p = formNum(r.pcs) ?? 0;
    if (!code && !cat && !m && !p) continue;
    const row = `Row ${i + 1}`;
    const v = byCode.get(normCode(code));
    if (!v) return `${row}: design ${code || "(empty)"} is not in the design list.`;
    const c = cats.find((x) => x.name.toLowerCase() === cat) ?? cats.find((x) => cat && x.name.toLowerCase().startsWith(cat));
    if (!c) return `${row}: choose the category.`;
    if (m < 0 || p < 0 || !Number.isInteger(p)) return `${row}: metres and pieces must be positive numbers.`;
    if (!m && !p) return `${row}: enter the metres and/or number of pieces.`;
    const k = `${v}:${c.id}`;
    const e = merged.get(k);
    if (e) {
      e.m += m;
      e.p += p;
    } else merged.set(k, { v, c: c.id, m, p });
  }
  return [...merged.values()];
}

export async function saveClothOrder(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser();
  const id = formInt(fd.get("id"));
  const orderDate = formStr(fd.get("order_date"));
  if (!validDate(orderDate)) return { error: "Enter the order date." };
  const lines = await clothLines(String(fd.get("rows") ?? "[]"));
  if (typeof lines === "string") return { error: lines };
  if (!lines.length) return { error: "Add at least one design with metres or pieces." };
  const clothVendor = await vendorFrom(fd, "cloth_vendor", "cloth", true);
  if (typeof clothVendor === "string") return { error: clothVendor };
  const designVendor = await vendorFrom(fd, "design_vendor", "design", false);
  if (typeof designVendor === "string") return { error: designVendor };

  const sent = fd.get("sent") === "on";
  const designDays = formInt(fd.get("design_days"));
  const v = {
    fabric: formStr(fd.get("fabric")),
    job: formStr(fd.get("job_no")),
    challan: formStr(fd.get("challan_no")),
    notes: formStr(fd.get("notes")),
  };
  const orderNo = formStr(fd.get("order_no")) ?? (await nextNo("cloth_orders"));
  const coId = id ?? (await nextId("cloth_orders"));
  const json = JSON.stringify(lines);
  const qs: Query[] = [];
  if (id) {
    qs.push(sql`UPDATE cloth_orders SET order_no = ${orderNo}, order_date = ${orderDate}, cloth_vendor_id = ${clothVendor}, fabric = ${v.fabric},
                design_vendor_id = ${designVendor}, job_no = ${v.job}, challan_no = ${v.challan}, notes = ${v.notes}
                WHERE id = ${id}`);
    qs.push(sql`DELETE FROM cloth_order_lines cl WHERE cl.cloth_order_id = ${id} AND NOT EXISTS (
                  SELECT 1 FROM jsonb_to_recordset(${json}::jsonb) AS x(v int, c int, m numeric, p int) WHERE x.v = cl.variant_id AND x.c = cl.category_id)`);
  } else {
    const status = sent ? "at_designer" : "ordered";
    const due = sent && designDays !== null ? addDaysSkipSundays(orderDate!, designDays) : null;
    qs.push(sql`INSERT INTO cloth_orders (id, order_no, order_date, cloth_vendor_id, fabric, design_vendor_id, status, job_no, challan_no, sent_date, design_days, design_due, notes, created_by)
                VALUES (${coId}, ${orderNo}, ${orderDate}, ${clothVendor}, ${v.fabric}, ${designVendor}, ${status}, ${v.job}, ${v.challan},
                        ${sent ? orderDate : null}, ${designDays}, ${due}, ${v.notes}, ${me.id})`);
  }
  qs.push(sql`INSERT INTO cloth_order_lines (cloth_order_id, variant_id, category_id, meters, pcs)
              SELECT ${coId}, x.v, x.c, x.m, x.p FROM jsonb_to_recordset(${json}::jsonb) AS x(v int, c int, m numeric, p int)
              ON CONFLICT (cloth_order_id, variant_id, category_id) DO UPDATE SET meters = EXCLUDED.meters, pcs = EXCLUDED.pcs`);
  qs.push(auditQuery(me.id, id ? "edit_cloth_order" : "add_cloth_order", "cloth_order", coId, { orderNo }));
  try {
    await sql.transaction(qs);
  } catch (e) {
    return { error: dbError(e, `Cloth order number ${orderNo} is already used.`) };
  }
  revalidatePath("/cloth");
  redirect(`/cloth/${coId}`);
}

export async function clothSentToDesigner(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser();
  const id = formInt(fd.get("id"))!;
  const sentDate = formStr(fd.get("sent_date"));
  if (!validDate(sentDate)) return { error: "Enter the date." };
  const designVendor = await vendorFrom(fd, "design_vendor", "design", true);
  if (typeof designVendor === "string") return { error: designVendor };
  const days = formInt(fd.get("design_days"));
  const due = days !== null ? addDaysSkipSundays(sentDate!, days) : null;
  await sql.transaction([
    sql`UPDATE cloth_orders SET status = 'at_designer', design_vendor_id = ${designVendor}, sent_date = ${sentDate}, design_days = ${days}, design_due = ${due},
        job_no = coalesce(${formStr(fd.get("job_no"))}, job_no), challan_no = coalesce(${formStr(fd.get("challan_no"))}, challan_no)
        WHERE id = ${id} AND status IN ('ordered', 'at_designer')`,
    auditQuery(me.id, "cloth_at_designer", "cloth_order", id, { due }),
  ]);
  revalidatePath(`/cloth/${id}`);
  return { ok: "Marked as at the designer." };
}

export async function clothReceived(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser();
  const id = formInt(fd.get("id"))!;
  const date = formStr(fd.get("received_date"));
  if (!validDate(date)) return { error: "Enter the date." };
  await sql.transaction([
    sql`UPDATE cloth_orders SET status = 'received', received_date = ${date}, sent_date = coalesce(sent_date, ${date}) WHERE id = ${id} AND status <> 'cancelled'`,
    auditQuery(me.id, "cloth_received", "cloth_order", id),
  ]);
  revalidatePath(`/cloth/${id}`);
  return { ok: "Design work received — ready for stitching." };
}

export async function setClothStatus(id: number, status: "ordered" | "at_designer" | "cancelled") {
  const me = await requireAdmin();
  await sql.transaction([
    sql`UPDATE cloth_orders SET status = ${status}, received_date = CASE WHEN ${status} = 'cancelled' THEN received_date ELSE NULL END WHERE id = ${id}`,
    auditQuery(me.id, "cloth_status_" + status, "cloth_order", id),
  ]);
  revalidatePath(`/cloth/${id}`);
}

// ---------- Stitch orders ----------

export async function saveStitchOrder(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser();
  const id = formInt(fd.get("id"));
  const issueDate = formStr(fd.get("issue_date"));
  if (!validDate(issueDate)) return { error: "Enter the date given to the tailor." };
  const days = formInt(fd.get("days"));
  if (days === null || days < 0 || days > 365) return { error: "Enter in how many days the tailor will return the pieces." };
  const grid = await resolveGrid(String(fd.get("rows") ?? "[]"));
  if (typeof grid === "string") return { error: grid };
  if (!grid.lines.length) return { error: "Enter at least one design with size quantities." };
  const tailor = await vendorFrom(fd, "tailor", "tailor", true);
  if (typeof tailor === "string") return { error: tailor };
  const clothOrderId = formInt(fd.get("cloth_order_id"));
  const due = addDaysSkipSundays(issueDate!, days);
  const notes = formStr(fd.get("notes"));

  if (id) {
    // Cannot go below what the tailor already returned.
    const rec = await sql`SELECT ss.*, vi.code FROM stitch_status ss JOIN variant_info vi ON vi.id = ss.variant_id WHERE ss.stitch_order_id = ${id} AND ss.received > 0`;
    const m = new Map(grid.lines.map((l) => [`${l.variant_id}:${l.category_id}:${l.size}`, l.qty]));
    for (const r of rec) {
      if ((m.get(`${r.variant_id}:${r.category_id}:${r.size}`) ?? 0) < r.received)
        return { error: `${r.code} size ${r.size}: ${r.received} pcs already received, so given qty cannot be less.` };
    }
  }

  const slipNo = formStr(fd.get("slip_no")) ?? (await nextNo("stitch_orders"));
  const soId = id ?? (await nextId("stitch_orders"));
  const json = JSON.stringify(grid.lines.map((l) => ({ v: l.variant_id, c: l.category_id, s: l.size, q: l.qty })));
  const qs: Query[] = [];
  if (id) {
    qs.push(sql`UPDATE stitch_orders SET slip_no = ${slipNo}, tailor_id = ${tailor}, cloth_order_id = ${clothOrderId}, issue_date = ${issueDate},
                days = ${days}, due_date = ${due}, notes = ${notes}, status = CASE WHEN status = 'closed' THEN 'open' ELSE status END WHERE id = ${id}`);
    qs.push(sql`DELETE FROM stitch_lines sl WHERE sl.stitch_order_id = ${id} AND NOT EXISTS (
                  SELECT 1 FROM jsonb_to_recordset(${json}::jsonb) AS x(v int, c int, s int, q int) WHERE x.v = sl.variant_id AND x.c = sl.category_id AND x.s = sl.size)`);
  } else {
    qs.push(sql`INSERT INTO stitch_orders (id, slip_no, tailor_id, cloth_order_id, issue_date, days, due_date, notes, created_by)
                VALUES (${soId}, ${slipNo}, ${tailor}, ${clothOrderId}, ${issueDate}, ${days}, ${due}, ${notes}, ${me.id})`);
  }
  qs.push(sql`INSERT INTO stitch_lines (stitch_order_id, variant_id, category_id, size, qty)
              SELECT ${soId}, x.v, x.c, x.s, x.q FROM jsonb_to_recordset(${json}::jsonb) AS x(v int, c int, s int, q int)
              ON CONFLICT (stitch_order_id, variant_id, category_id, size) DO UPDATE SET qty = EXCLUDED.qty`);
  qs.push(auditQuery(me.id, id ? "edit_stitch_order" : "add_stitch_order", "stitch_order", soId, { slipNo, pcs: grid.total, due }));
  try {
    await sql.transaction(qs);
  } catch (e) {
    return { error: dbError(e, `Slip number ${slipNo} is already used.`) };
  }
  revalidatePath("/stitch");
  redirect(`/stitch/${soId}`);
}

export async function receiveStitch(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser();
  const id = formInt(fd.get("id"))!;
  const date = formStr(fd.get("received_date"));
  if (!validDate(date)) return { error: "Enter the date received." };
  const grid = await resolveGrid(String(fd.get("rows") ?? "[]"));
  if (typeof grid === "string") return { error: grid };
  if (!grid.lines.length) return { error: "Enter the received quantities." };
  const status = await sql`SELECT ss.*, vi.code FROM stitch_status ss JOIN variant_info vi ON vi.id = ss.variant_id WHERE ss.stitch_order_id = ${id}`;
  const [so] = await sql`SELECT status FROM stitch_orders WHERE id = ${id}`;
  if (!so || so.status === "cancelled") return { error: "This slip is cancelled." };
  const map = new Map(status.map((r) => [`${r.variant_id}:${r.category_id}:${r.size}`, r]));
  for (const l of grid.lines) {
    const s = map.get(`${l.variant_id}:${l.category_id}:${l.size}`);
    if (!s) return { error: `Size ${l.size} of this design was not given on this slip. Edit the slip first if the tailor made extra.` };
    if (l.qty > s.issued - s.received) return { error: `${s.code} size ${l.size}: only ${s.issued - s.received} pcs are pending with the tailor.` };
  }
  const rid = await nextId("stitch_receipts");
  const json = JSON.stringify(grid.lines.map((l) => ({ v: l.variant_id, c: l.category_id, s: l.size, q: l.qty })));
  await sql.transaction([
    sql`INSERT INTO stitch_receipts (id, stitch_order_id, received_date, notes, created_by) VALUES (${rid}, ${id}, ${date}, ${formStr(fd.get("notes"))}, ${me.id})`,
    sql`INSERT INTO stitch_receipt_lines (receipt_id, variant_id, category_id, size, qty)
        SELECT ${rid}, x.v, x.c, x.s, x.q FROM jsonb_to_recordset(${json}::jsonb) AS x(v int, c int, s int, q int)`,
    // Nothing left with the tailor -> slip is done.
    sql`UPDATE stitch_orders SET status = 'closed' WHERE id = ${id} AND status = 'open'
        AND NOT EXISTS (SELECT 1 FROM stitch_status WHERE stitch_order_id = ${id} AND pending > 0)`,
    // Received pieces go to waiting customer orders (oldest first); the rest is stock.
    autoAssignQuery(),
    auditQuery(me.id, "receive_stitch", "stitch_order", id, { receipt: rid, pcs: grid.total }),
  ]);
  revalidatePath("/stitch");
  redirect(`/stitch/${id}?received=${grid.total}`);
}

export async function deleteReceipt(receiptId: number): Promise<string | void> {
  const me = await requireAdmin();
  const [r] = await sql`SELECT stitch_order_id FROM stitch_receipts WHERE id = ${receiptId}`;
  if (!r) return;
  // Only if the pieces are still in free stock.
  const bad = await sql`
    SELECT 1 FROM stitch_receipt_lines l JOIN item_stock s ON s.variant_id = l.variant_id AND s.category_id = l.category_id AND s.size = l.size
    WHERE l.receipt_id = ${receiptId} AND s.free < l.qty`;
  if (bad.length) return "These pieces are already ready to send to customers. Take them back first (Stock → Change who gets stock).";
  await sql.transaction([
    sql`DELETE FROM stitch_receipts WHERE id = ${receiptId}`,
    sql`UPDATE stitch_orders SET status = 'open' WHERE id = ${r.stitch_order_id} AND status = 'closed'`,
    auditQuery(me.id, "delete_receipt", "stitch_order", r.stitch_order_id, { receipt: receiptId }),
  ]);
  revalidatePath(`/stitch/${r.stitch_order_id}`);
}

export async function setStitchStatus(id: number, status: "open" | "closed" | "cancelled"): Promise<string | void> {
  const me = await requireUser();
  if (status === "cancelled") {
    if (me.role !== "admin") return;
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM stitch_receipts WHERE stitch_order_id = ${id}`;
    if (n > 0) return "Pieces were already received on this slip; close it instead.";
  }
  await sql.transaction([sql`UPDATE stitch_orders SET status = ${status} WHERE id = ${id}`, auditQuery(me.id, "stitch_status_" + status, "stitch_order", id)]);
  revalidatePath(`/stitch/${id}`);
}

// ---------- Stock adjustments ----------

export async function adjustStock(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser();
  const reason = fd.get("reason") === "adjust" ? "adjust" : "opening";
  const sign = fd.get("sign") === "minus" ? -1 : 1;
  if (sign < 0 && me.role !== "admin") return { error: "Only admin can reduce stock." };
  const grid = await resolveGrid(String(fd.get("rows") ?? "[]"));
  if (typeof grid === "string") return { error: grid };
  if (!grid.lines.length) return { error: "Enter the quantities." };
  if (sign < 0) {
    const stock = await sql`SELECT variant_id, category_id, size, free FROM item_stock`;
    const m = new Map(stock.map((s) => [`${s.variant_id}:${s.category_id}:${s.size}`, s.free]));
    for (const l of grid.lines) {
      if (l.qty > (m.get(`${l.variant_id}:${l.category_id}:${l.size}`) ?? 0)) return { error: `Size ${l.size}: cannot remove more than the free stock.` };
    }
  }
  const json = JSON.stringify(grid.lines.map((l) => ({ v: l.variant_id, c: l.category_id, s: l.size, q: l.qty * sign })));
  const note = formStr(fd.get("note"));
  await sql.transaction([
    sql`INSERT INTO stock_moves (variant_id, category_id, size, qty, reason, note, created_by)
        SELECT x.v, x.c, x.s, x.q, ${reason}, ${note}, ${me.id} FROM jsonb_to_recordset(${json}::jsonb) AS x(v int, c int, s int, q int)`,
    autoAssignQuery(),
    auditQuery(me.id, "stock_" + reason, "stock", null, { pcs: grid.total * sign, note }),
  ]);
  revalidatePath("/stock");
  redirect("/stock");
}

/** One-click status change from the cloth list: "12:at_designer" or "12:received". */
export async function quickClothStatus(arg: string): Promise<string | void> {
  const me = await requireUser();
  const [idText, to] = arg.split(":");
  const id = Number(idText);
  if (!Number.isInteger(id)) return;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  if (to === "at_designer") {
    const [r] = await sql`UPDATE cloth_orders SET status = 'at_designer', sent_date = ${today} WHERE id = ${id} AND status = 'ordered' AND design_vendor_id IS NOT NULL RETURNING id`;
    if (!r) return "Open the cloth order and choose the design vendor first.";
  } else if (to === "received") {
    await sql`UPDATE cloth_orders SET status = 'received', received_date = ${today}, sent_date = coalesce(sent_date, ${today})
              WHERE id = ${id} AND status IN ('ordered', 'at_designer')`;
  } else return;
  await auditQuery(me.id, "cloth_" + to, "cloth_order", id, { quick: true });
  revalidatePath("/cloth");
}

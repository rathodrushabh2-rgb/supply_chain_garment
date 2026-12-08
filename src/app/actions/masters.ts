"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/components/ActionForm";
import { requireAdmin, requireUser } from "@/lib/auth";
import { auditQuery, nextId, sql, type Query } from "@/lib/db";
import { dbError, formInt, formNum, formStr, validPassword, validUsername } from "@/lib/validate";

// ---------- Customers ----------

export async function saveCustomer(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser();
  const id = formInt(fd.get("id"));
  const name = formStr(fd.get("name"));
  if (!name) return { error: "Enter the customer name." };
  const v = { city: formStr(fd.get("city")), phone: formStr(fd.get("phone")), gstin: formStr(fd.get("gstin")), notes: formStr(fd.get("notes")) };
  try {
    if (id) {
      await sql`UPDATE customers SET name = ${name}, city = ${v.city}, phone = ${v.phone}, gstin = ${v.gstin}, notes = ${v.notes} WHERE id = ${id}`;
      await auditQuery(me.id, "edit_customer", "customer", id, { name });
      revalidatePath(`/customers/${id}`);
      return { ok: "Saved." };
    }
    const [r] = await sql`INSERT INTO customers (name, city, phone, gstin, notes) VALUES (${name}, ${v.city}, ${v.phone}, ${v.gstin}, ${v.notes}) RETURNING id`;
    await auditQuery(me.id, "add_customer", "customer", r.id, { name });
  } catch (e) {
    return { error: dbError(e, "A customer with this name already exists.") };
  }
  revalidatePath("/customers");
  return { ok: `Added ${name}.` };
}

export async function setCustomerActive(id: number, active: boolean) {
  const me = await requireAdmin();
  await sql`UPDATE customers SET active = ${active} WHERE id = ${id}`;
  await auditQuery(me.id, active ? "activate_customer" : "deactivate_customer", "customer", id);
  revalidatePath(`/customers/${id}`);
}

// ---------- Vendors ----------

const KINDS = ["cloth", "design", "tailor"] as const;

export async function saveVendor(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser();
  const id = formInt(fd.get("id"));
  const kind = String(fd.get("kind") ?? "");
  const name = formStr(fd.get("name"));
  if (!KINDS.includes(kind as any)) return { error: "Choose the vendor type." };
  if (!name) return { error: "Enter the name." };
  const v = { phone: formStr(fd.get("phone")), address: formStr(fd.get("address")), gstin: formStr(fd.get("gstin")), notes: formStr(fd.get("notes")) };
  try {
    if (id) {
      await sql`UPDATE vendors SET name = ${name}, phone = ${v.phone}, address = ${v.address}, gstin = ${v.gstin}, notes = ${v.notes} WHERE id = ${id}`;
      await auditQuery(me.id, "edit_vendor", "vendor", id, { name });
      revalidatePath(`/vendors/${id}`);
      return { ok: "Saved." };
    }
    const [r] = await sql`INSERT INTO vendors (kind, name, phone, address, gstin, notes) VALUES (${kind}, ${name}, ${v.phone}, ${v.address}, ${v.gstin}, ${v.notes}) RETURNING id`;
    await auditQuery(me.id, "add_vendor", "vendor", r.id, { kind, name });
  } catch (e) {
    return { error: dbError(e, "This name already exists for that type.") };
  }
  revalidatePath("/vendors");
  return { ok: `Added ${name}.` };
}

export async function setVendorActive(id: number, active: boolean) {
  const me = await requireAdmin();
  await sql`UPDATE vendors SET active = ${active} WHERE id = ${id}`;
  await auditQuery(me.id, active ? "activate_vendor" : "deactivate_vendor", "vendor", id);
  revalidatePath(`/vendors/${id}`);
}

// ---------- Categories ----------

export async function saveCategory(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireAdmin();
  const id = formInt(fd.get("id"));
  const name = formStr(fd.get("name"));
  const sort = formInt(fd.get("sort")) ?? 0;
  if (!name) return { error: "Enter the category name." };
  try {
    if (id) {
      const active = fd.get("active") === "on";
      await sql`UPDATE categories SET name = ${name}, sort = ${sort}, active = ${active} WHERE id = ${id}`;
    } else {
      await sql`INSERT INTO categories (name, sort) VALUES (${name}, ${sort})`;
    }
    await auditQuery(me.id, id ? "edit_category" : "add_category", "category", id, { name });
  } catch (e) {
    return { error: dbError(e, "This category already exists.") };
  }
  revalidatePath("/settings");
  return { ok: "Saved." };
}

// ---------- Users ----------

export async function saveUser(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireAdmin();
  const id = formInt(fd.get("id"));
  const name = formStr(fd.get("name"));
  const username = String(fd.get("username") ?? "").trim().toLowerCase();
  const role = fd.get("role") === "admin" ? "admin" : "staff";
  const password = String(fd.get("password") ?? "");
  if (!name) return { error: "Enter the name." };
  try {
    if (id) {
      if (id === me.id && role !== "admin") return { error: "You cannot remove your own admin rights." };
      const active = id === me.id ? true : fd.get("active") === "on";
      await sql`UPDATE users SET name = ${name}, role = ${role}, active = ${active} WHERE id = ${id}`;
      if (password) {
        if (!validPassword(password)) return { error: "Password must be at least 6 characters." };
        await sql`UPDATE users SET pass_hash = ${await bcrypt.hash(password, 10)}, failed_logins = 0, locked_until = NULL WHERE id = ${id}`;
      }
      await auditQuery(me.id, "edit_user", "user", id, { name, role, active, password_changed: !!password });
    } else {
      if (!validUsername(username)) return { error: "Username: 3–20 letters/numbers, no spaces." };
      if (!validPassword(password)) return { error: "Password must be at least 6 characters." };
      const [r] = await sql`INSERT INTO users (name, username, pass_hash, role) VALUES (${name}, ${username}, ${await bcrypt.hash(password, 10)}, ${role}) RETURNING id`;
      await auditQuery(me.id, "add_user", "user", r.id, { name, username, role });
    }
  } catch (e) {
    return { error: dbError(e, "This username is taken.") };
  }
  revalidatePath("/settings");
  return { ok: "Saved." };
}

// ---------- Designs ----------

type VariantIn = { no: number; colour: string | null; id?: number | null };

function parseVariants(fd: FormData): VariantIn[] | string {
  let raw: unknown;
  try {
    raw = JSON.parse(String(fd.get("variants") ?? "[]"));
  } catch {
    return "Could not read the colour list.";
  }
  if (!Array.isArray(raw)) return "Could not read the colour list.";
  const out: VariantIn[] = [];
  const seen = new Set<number>();
  for (const v of raw as any[]) {
    const no = Number(v.no);
    if (!Number.isInteger(no) || no < 1 || no > 999) return "Colour numbers must be 1, 2, 3 …";
    if (seen.has(no)) return `Colour /${no} is listed twice.`;
    seen.add(no);
    out.push({ no, colour: formStr(v.colour)?.toUpperCase() ?? null, id: v.id ? Number(v.id) : null });
  }
  if (!out.length) return "Add at least one colour.";
  return out;
}

function parseRates(fd: FormData): { cat: number; rate: number }[] {
  const out: { cat: number; rate: number }[] = [];
  for (const [k, v] of fd.entries()) {
    const m = k.match(/^rate_(\d+)$/);
    const n = formNum(v);
    if (m && n !== null && n >= 0) out.push({ cat: Number(m[1]), rate: n });
  }
  return out;
}

export async function saveDesign(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser();
  const admin = me.role === "admin";
  const id = formInt(fd.get("id"));
  const designNo = formInt(fd.get("design_no"));
  if (!designNo || designNo < 1) return { error: "Enter the design number." };
  const variants = parseVariants(fd);
  if (typeof variants === "string") return { error: variants };
  const name = formStr(fd.get("name"));
  const fabric = formStr(fd.get("fabric"));
  const categoryId = formInt(fd.get("category_id"));
  const notes = formStr(fd.get("notes"));
  const rates = admin ? parseRates(fd) : [];

  const designId = id ?? (await nextId("designs"));
  const qs: Query[] = [];
  if (id) {
    qs.push(sql`UPDATE designs SET design_no = ${designNo}, name = ${name}, fabric = ${fabric}, category_id = ${categoryId}, notes = ${notes} WHERE id = ${id}`);
  } else {
    qs.push(sql`INSERT INTO designs (id, design_no, name, fabric, category_id, notes, created_by)
                VALUES (${designId}, ${designNo}, ${name}, ${fabric}, ${categoryId}, ${notes}, ${me.id})`);
  }
  // Colours are never deleted (orders may point at them); renumbering keeps the row.
  qs.push(sql`INSERT INTO design_variants (design_id, variant_no, colour)
              SELECT ${designId}, x.no, x.colour FROM jsonb_to_recordset(${JSON.stringify(variants)}::jsonb) AS x(no int, colour text)
              ON CONFLICT (design_id, variant_no) DO UPDATE SET colour = EXCLUDED.colour, active = TRUE`);
  if (admin) {
    qs.push(sql`DELETE FROM design_rates WHERE design_id = ${designId}`);
    qs.push(sql`INSERT INTO design_rates (design_id, category_id, rate)
                SELECT ${designId}, x.cat, x.rate FROM jsonb_to_recordset(${JSON.stringify(rates)}::jsonb) AS x(cat int, rate numeric)`);
  }
  qs.push(auditQuery(me.id, id ? "edit_design" : "add_design", "design", designId, { designNo, variants: variants.length }));
  try {
    await sql.transaction(qs);
  } catch (e) {
    return { error: dbError(e, `Design number ${designNo} already exists.`) };
  }
  revalidatePath("/designs");
  if (fd.get("next") === "new") redirect("/designs/new?saved=" + designNo);
  redirect(`/designs/${designId}`);
}

export async function setVariantActive(id: number, active: boolean) {
  const me = await requireAdmin();
  const [r] = await sql`UPDATE design_variants SET active = ${active} WHERE id = ${id} RETURNING design_id`;
  await auditQuery(me.id, active ? "activate_variant" : "hide_variant", "variant", id);
  revalidatePath(`/designs/${r?.design_id}`);
}

import "server-only";
import { sql } from "./db";
import type { CategoryOpt, VariantOpt } from "@/components/EntryGrid";

export async function getVariants(): Promise<VariantOpt[]> {
  const rows = await sql`SELECT id, code, colour, design_id, default_category_id FROM variant_info
                         WHERE active ORDER BY design_no DESC, variant_no`;
  return rows.map((r) => ({ id: r.id, code: r.code, colour: r.colour, designId: r.design_id, catId: r.default_category_id }));
}

export async function getCategories(all = false): Promise<CategoryOpt[]> {
  const rows = all
    ? await sql`SELECT id, name FROM categories ORDER BY sort, name`
    : await sql`SELECT id, name FROM categories WHERE active ORDER BY sort, name`;
  return rows.map((r) => ({ id: r.id, name: r.name }));
}

/** "designId:categoryId" -> rate. Admin screens only. */
export async function getRates(): Promise<Record<string, number>> {
  const rows = await sql`SELECT design_id, category_id, rate FROM design_rates`;
  return Object.fromEntries(rows.map((r) => [`${r.design_id}:${r.category_id}`, r.rate]));
}

export async function getVendors(kind: "cloth" | "design" | "tailor") {
  return (await sql`SELECT id, name FROM vendors WHERE kind = ${kind} AND active ORDER BY name`) as { id: number; name: string }[];
}

export async function getCustomers() {
  return (await sql`SELECT id, name, city FROM customers WHERE active ORDER BY name`) as { id: number; name: string; city: string | null }[];
}

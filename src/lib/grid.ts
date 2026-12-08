import "server-only";
import { sql } from "./db";
import { SIZES, normCode } from "./sizes";

export type ResolvedLine = { variant_id: number; design_id: number; category_id: number; size: number; qty: number; rate: number | null };

async function lookups() {
  const [variants, cats, rates] = await Promise.all([
    sql`SELECT id, code, design_id FROM variant_info`,
    sql`SELECT id, name FROM categories`,
    sql`SELECT design_id, category_id, rate FROM design_rates`,
  ]);
  const byCode = new Map(variants.map((v) => [v.code, v]));
  const catByName = (s: string) => {
    const t = s.trim().toLowerCase();
    return cats.find((c) => c.name.toLowerCase() === t) ?? cats.find((c) => c.name.toLowerCase().startsWith(t));
  };
  const rateMap = new Map(rates.map((r) => [`${r.design_id}:${r.category_id}`, Number(r.rate)]));
  return { byCode, catByName, rateMap };
}

export function parseRows(json: string): Record<string, string>[] | string {
  try {
    const rows = JSON.parse(json);
    if (!Array.isArray(rows)) throw new Error();
    return rows.filter((r) => r && typeof r === "object");
  } catch {
    return "Could not read the grid. Please try again.";
  }
}

/**
 * Turns entry-grid rows (code, category, s30..s50, rate) into one line per size.
 * Rows for the same design colour + category are added together.
 */
export async function resolveGrid(json: string, opts: { withRate?: boolean } = {}) {
  const rows = parseRows(json);
  if (typeof rows === "string") return rows;
  const { byCode, catByName, rateMap } = await lookups();
  const merged = new Map<string, ResolvedLine>();
  let total = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const code = String(r.code ?? "").trim();
    const cat = String(r.category ?? "").trim();
    const sizes = SIZES.map((s) => ({ s, q: Number(String(r["s" + s] ?? "").trim() || 0) }));
    const any = sizes.some((x) => x.q);
    if (!code && !cat && !any) continue;
    const row = `Row ${i + 1}`;
    const v = byCode.get(normCode(code));
    if (!code) return `${row}: enter the design number (like 2972/4).`;
    if (!v) return `${row}: design ${code} is not in the design list. Add it under Designs first.`;
    const c = cat ? catByName(cat) : undefined;
    if (!c) return `${row}: choose the category (Kurta, Jacket …).`;
    if (!any) return `${row}: enter at least one size quantity for ${v.code}.`;
    let rate: number | null = null;
    if (opts.withRate && String(r.rate ?? "").trim() !== "") {
      rate = Number(String(r.rate).replace(/[₹,\s]/g, ""));
      if (!Number.isFinite(rate) || rate < 0) return `${row}: the rate is not a number.`;
    }
    for (const { s, q } of sizes) {
      if (!q) continue;
      if (!Number.isInteger(q) || q < 0 || q > 99999) return `${row}: size ${s} quantity must be a whole number.`;
      const k = `${v.id}:${c.id}:${s}`;
      const e = merged.get(k);
      if (e) {
        e.qty += q;
        if (e.rate === null) e.rate = rate;
      } else merged.set(k, { variant_id: v.id, design_id: v.design_id, category_id: c.id, size: s, qty: q, rate });
      total += q;
    }
  }
  return {
    lines: [...merged.values()],
    total,
    designRate: (l: { design_id: number; category_id: number }) => rateMap.get(`${l.design_id}:${l.category_id}`) ?? null,
  };
}

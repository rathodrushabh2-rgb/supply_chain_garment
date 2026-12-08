import { SIZES } from "./sizes";

export type SizeLine = { variant_id: number; category_id: number; size: number; qty: number; [k: string]: any };

/** Lines (one per size) -> one row per variant + category with s30..s50 and total. */
export function pivotSizes<T extends SizeLine>(lines: T[], qtyKey: keyof T = "qty", extraKey?: (l: T) => string) {
  const map = new Map<string, { first: T; sizes: Record<number, number>; total: number }>();
  for (const l of lines) {
    const k = `${l.variant_id}:${l.category_id}${extraKey ? ":" + extraKey(l) : ""}`;
    let e = map.get(k);
    if (!e) map.set(k, (e = { first: l, sizes: {}, total: 0 }));
    const q = Number(l[qtyKey] ?? 0);
    e.sizes[l.size] = (e.sizes[l.size] ?? 0) + q;
    e.total += q;
  }
  return [...map.values()];
}

export const sizeCols = (blankZero = true) =>
  SIZES.map((s) => ({ key: "s" + s, label: String(s), type: "int" as const, sum: true, blankZero, width: 44 }));

export const sizeFields = (sizes: Record<number, number>) => Object.fromEntries(SIZES.map((s) => ["s" + s, sizes[s] ?? 0]));

/** Garment sizes used everywhere: 30, 32 … 50. */
export const SIZES = [30, 32, 34, 36, 38, 40, 42, 44, 46, 48, 50] as const;
export type Size = (typeof SIZES)[number];
export const isSize = (n: number): n is Size => (SIZES as readonly number[]).includes(n);

/** "2972/4", "2972 / 4 / CREAM", "2972-4" -> { design: 2972, variant: 4 } */
export function parseCode(s: string): { design: number; variant: number } | null {
  const m = String(s ?? "").trim().match(/^(\d+)\s*[\/\-]\s*(\d+)/);
  if (!m) return null;
  return { design: Number(m[1]), variant: Number(m[2]) };
}

export const normCode = (s: string) => {
  const p = parseCode(s);
  return p ? `${p.design}/${p.variant}` : String(s ?? "").trim();
};

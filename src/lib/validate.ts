export const validUsername = (u: string) => /^[a-z0-9_.]{3,20}$/.test(u);
export const validPassword = (p: string) => p.length >= 6 && p.length <= 72;
export const validDate = (d: string | null) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));

/** Form number; null for empty / invalid. */
export function formNum(v: FormDataEntryValue | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/[₹,\s]/g, "");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export const formStr = (v: FormDataEntryValue | null | undefined) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
};

export const formInt = (v: FormDataEntryValue | null | undefined) => {
  const n = formNum(v);
  return n !== null && Number.isInteger(n) ? n : null;
};

/** Postgres unique-violation -> friendly message. */
export function dbError(e: unknown, dup = "That number is already used."): string {
  const err = e as { code?: string; message?: string };
  if (err?.code === "23505") return dup;
  if (err?.code === "P0001" && err.message) return err.message;
  if (err?.code === "23514") return "A quantity is not allowed (check that reserved/dispatched pieces are not more than ordered).";
  console.error(e);
  return "Could not save. Please try again.";
}

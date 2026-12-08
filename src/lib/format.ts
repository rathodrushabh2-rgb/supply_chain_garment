export function money(v: number | string | null | undefined) {
  const n = Number(v ?? 0);
  return "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
}

export function int(v: number | string | null | undefined) {
  return Number(v ?? 0).toLocaleString("en-IN");
}

export function dateTime(v: string | Date | null | undefined) {
  if (!v) return "";
  return new Date(v).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

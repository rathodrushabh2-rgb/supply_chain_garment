// Calendar helpers on "YYYY-MM-DD" strings (India time), safe on server and in the browser.

export function today(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

/** Any date value (string, Date) -> "YYYY-MM-DD". */
export function ymd(v: unknown): string {
  if (v instanceof Date) return v.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  return String(v ?? "").slice(0, 10);
}

const toUTC = (v: string | Date) => {
  const [y, m, day] = ymd(v).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
};
const fromUTC = (d: Date) => d.toISOString().slice(0, 10);

/** Add working days, not counting Sundays. 7 days from a Monday is the Tuesday after next Sunday. */
export function addDaysSkipSundays(startIn: string | Date, days: number): string {
  const start = ymd(startIn);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return start;
  const d = toUTC(start);
  let n = 0;
  while (n < days) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() !== 0) n++;
  }
  // A due date never falls on a Sunday.
  if (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1);
  return fromUTC(d);
}

/** Days from today until the date (negative = overdue). */
export function daysLeft(date: string | Date | null | undefined): number | null {
  if (!date) return null;
  return Math.round((toUTC(date).getTime() - toUTC(today()).getTime()) / 86400000);
}

export function fmtDate(d: string | Date | null | undefined): string {
  if (!d) return "";
  const [y, m, day] = ymd(d).split("-");
  if (!m) return String(d);
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m) - 1];
  return `${day} ${mon} ${y.slice(2)}`;
}

import { daysLeft } from "./dates";

export const CLOTH_TONES = {
  "With cloth vendor": "blue",
  "At designer": "violet",
  "Late at designer": "red",
  "Ready to stitch": "green",
  "All given to tailor": "gray",
  Cancelled: "gray",
} as const;

export function clothState(r: { status: string; design_due: string | null; to_issue: number }) {
  if (r.status === "cancelled") return "Cancelled";
  if (r.status === "ordered") return "With cloth vendor";
  if (r.status === "at_designer") return (daysLeft(r.design_due) ?? 0) < 0 ? "Late at designer" : "At designer";
  return r.to_issue > 0 ? "Ready to stitch" : "All given to tailor";
}

export const SLIP_TONES = { Overdue: "red", "Due today": "amber", Pending: "blue", Done: "green", Closed: "gray", Cancelled: "gray" } as const;

export function slipState(r: { status: string; due_date: string; pending: number }) {
  if (r.status === "cancelled") return "Cancelled";
  if (r.status === "closed") return r.pending > 0 ? "Closed" : "Done";
  if (r.pending === 0) return "Done";
  const d = daysLeft(r.due_date) ?? 0;
  return d < 0 ? "Overdue" : d === 0 ? "Due today" : "Pending";
}

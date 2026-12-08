import { daysLeft, fmtDate } from "@/lib/dates";

export function DueDays({ date, done }: { date: string; done?: boolean }) {
  const d = daysLeft(date) ?? 0;
  const tone = done ? "text-muted" : d < 0 ? "text-red-600" : d <= 1 ? "text-amber-600" : "text-ink";
  const note = done ? "" : d < 0 ? ` · ${-d} day${d === -1 ? "" : "s"} late` : d === 0 ? " · today" : ` · in ${d} day${d === 1 ? "" : "s"}`;
  return (
    <span className={tone}>
      {fmtDate(date)}
      <span className="font-normal">{note}</span>
    </span>
  );
}

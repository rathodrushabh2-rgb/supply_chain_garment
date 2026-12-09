"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { Icon } from "./Icon";
import { fmtDate } from "@/lib/dates";

export type Tone = "green" | "red" | "amber" | "blue" | "gray" | "violet";
export type Column = {
  key: string;
  label: string;
  type?: "text" | "int" | "money" | "date" | "badge" | "action";
  /** For type "action": row field passed to the table's onAction (when the row has no link). */
  argKey?: string;
  /** Show a total in the footer. */
  sum?: boolean;
  /** Row field holding a link for this cell. */
  hrefKey?: string;
  /** For type "badge": value -> colour. */
  tones?: Record<string, Tone>;
  /** Hide zeros (blank cell), like a spreadsheet size grid. */
  blankZero?: boolean;
  /** Keep this column visible while scrolling sideways. */
  sticky?: boolean;
  width?: number;
  bold?: boolean;
};
export type TableRow = Record<string, string | number | null | undefined>;

export const TONES: Record<Tone, string> = {
  green: "bg-brand-100 text-brand-800",
  red: "bg-red-100 text-red-700",
  amber: "bg-amber-100 text-amber-800",
  blue: "bg-sky-100 text-sky-800",
  gray: "bg-slate-100 text-slate-600",
  violet: "bg-violet-100 text-violet-800",
};

const isNum = (c: Column) => c.type === "int" || c.type === "money";

export function fmtCell(c: Column, v: TableRow[string]): string {
  if (v === null || v === undefined || v === "") return "";
  if (c.type === "int") return Number(v) === 0 && c.blankZero ? "" : Number(v).toLocaleString("en-IN");
  if (c.type === "money") return Number(v) === 0 && c.blankZero ? "" : "₹" + Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  if (c.type === "date") return fmtDate(String(v));
  return String(v);
}

export async function exportXlsx(fileName: string, columns: Column[], rows: TableRow[]) {
  const { default: writeXlsxFile } = await import("write-excel-file");
  const header = columns.map((c) => ({ value: c.label, fontWeight: "bold" as const }));
  const body = rows.map((r) =>
    columns.map((c) => {
      const v = r[c.key];
      if (v === null || v === undefined || v === "") return null;
      if (isNum(c)) return { value: Number(v), type: Number };
      return { value: c.type === "date" ? String(v) : String(v), type: String };
    }),
  );
  await writeXlsxFile([header, ...body] as any, { fileName: fileName.endsWith(".xlsx") ? fileName : fileName + ".xlsx" });
}

/**
 * Spreadsheet-style table: row numbers, sticky header and totals, click a header to sort,
 * type to filter, and download as Excel.
 */
export function DataTable({
  columns,
  rows,
  fileName = "export",
  searchable = true,
  maxHeight = "calc(100vh - 220px)",
  empty = "Nothing here yet.",
  toolbar,
  onAction,
}: {
  columns: Column[];
  rows: TableRow[];
  fileName?: string;
  searchable?: boolean;
  maxHeight?: string;
  empty?: string;
  toolbar?: React.ReactNode;
  /** Server action run by "action" cells; may return a message to show. */
  onAction?: (arg: string) => Promise<string | void>;
}) {
  const [busy, startAction] = useTransition();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    let out = words.length
      ? rows.filter((r) => {
          const hay = columns.map((c) => fmtCell(c, r[c.key])).join(" ").toLowerCase();
          return words.every((w) => hay.includes(w));
        })
      : rows;
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      out = [...out].sort((a, b) => {
        const x = a[sort.key];
        const y = b[sort.key];
        if (col && isNum(col)) return (Number(x ?? 0) - Number(y ?? 0)) * sort.dir;
        return String(x ?? "").localeCompare(String(y ?? ""), "en", { numeric: true }) * sort.dir;
      });
    }
    return out;
  }, [rows, columns, q, sort]);

  const hasSum = columns.some((c) => c.sum);
  const totals = useMemo(
    () => Object.fromEntries(columns.filter((c) => c.sum).map((c) => [c.key, shown.reduce((s, r) => s + Number(r[c.key] ?? 0), 0)])),
    [shown, columns],
  );

  return (
    <div className="space-y-2">
      <div className="no-print flex flex-wrap items-center gap-2">
        {searchable && (
          <label className="relative w-full max-w-xs">
            <Icon name="search" size={15} className="absolute left-2.5 top-2.5 text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter rows…" className="input pl-8" />
          </label>
        )}
        {toolbar}
        <span className="ml-auto text-xs text-muted">
          {shown.length === rows.length ? `${rows.length} rows` : `${shown.length} of ${rows.length} rows`}
        </span>
        <button type="button" onClick={() => exportXlsx(fileName, columns, shown)} className="btn-secondary btn-sm" disabled={!shown.length}>
          <Icon name="download" size={15} /> Excel
        </button>
      </div>
      <div className="xl-wrap" style={{ maxHeight }}>
        <table className="xl">
          <thead>
            <tr>
              <th className="rn !left-0 !z-[3]">#</th>
              {columns.map((c) => (
                <th
                  key={c.key}
                  onClick={() => setSort((s) => (s?.key === c.key ? (s.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 }))}
                  className={`cursor-pointer hover:bg-[#E3E9EE] ${isNum(c) ? "text-right" : ""} ${c.sticky ? "left-9 z-[3]" : ""}`}
                  style={{ minWidth: c.width, ...(c.sticky ? { position: "sticky" } : {}) }}
                >
                  {c.label}
                  {sort?.key === c.key && <span className="ml-1 text-brand-600">{sort.dir === 1 ? "▲" : "▼"}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={i}>
                <td className="rn">{i + 1}</td>
                {columns.map((c) => {
                  const text = fmtCell(c, r[c.key]);
                  const href = c.hrefKey ? (r[c.hrefKey] as string | undefined) : undefined;
                  let content: React.ReactNode = text;
                  if (c.type === "badge" && text) content = <span className={`badge ${TONES[c.tones?.[text] ?? "gray"]}`}>{text}</span>;
                  if (c.type === "action" && text) {
                    content = href ? (
                      <Link href={href} className="btn-secondary btn-sm">
                        {text}
                      </Link>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        className="btn-secondary btn-sm"
                        onClick={() =>
                          startAction(async () => {
                            const msg = await onAction?.(String(r[c.argKey ?? ""] ?? ""));
                            if (msg) window.alert(msg);
                          })
                        }
                      >
                        {text}
                      </button>
                    );
                  } else if (href && text) content = <Link href={href} className="link">{content}</Link>;
                  return (
                    <td
                      key={c.key}
                      className={`${isNum(c) ? "num" : ""} ${c.bold ? "font-medium" : ""} ${c.sticky ? "sticky left-9 z-[1] bg-white" : ""}`}
                      style={{ minWidth: c.width }}
                    >
                      {content}
                    </td>
                  );
                })}
              </tr>
            ))}
            {!shown.length && (
              <tr>
                <td colSpan={columns.length + 1} className="h-20 text-center text-muted">
                  {rows.length ? "No rows match the filter." : empty}
                </td>
              </tr>
            )}
          </tbody>
          {hasSum && shown.length > 0 && (
            <tfoot>
              <tr>
                <td className="rn">Σ</td>
                {columns.map((c, i) => (
                  <td key={c.key} className={`${isNum(c) ? "num" : ""} ${c.sticky ? "sticky left-9 z-[3]" : ""}`}>
                    {c.sum ? fmtCell({ ...c, blankZero: false }, totals[c.key]) : i === 0 ? "Total" : ""}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

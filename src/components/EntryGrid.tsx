"use client";

import { useMemo, useRef } from "react";
import { ComboInput } from "./ComboInput";
import { Icon } from "./Icon";
import { normCode } from "@/lib/sizes";

export type VariantOpt = { id: number; code: string; colour: string | null; designId: number; catId: number | null };
export type CategoryOpt = { id: number; name: string };
export type GridRow = Record<string, string>;

export type GridCol = {
  key: string;
  label: string;
  kind: "variant" | "category" | "int" | "decimal" | "text" | "calc";
  width?: number;
  /** For kind "calc": computed display value. */
  calc?: (row: GridRow) => number | string;
  /** Footer total. */
  sum?: boolean;
  money?: boolean;
  /** Light highlight (e.g. size columns). */
  shade?: boolean;
  placeholder?: string;
};

export const blankRow = (): GridRow => ({});
const isBlank = (r: GridRow) => Object.values(r).every((v) => !v || !String(v).trim());

/** Lookup helpers shared by the forms. */
export function makeLookups(variants: VariantOpt[], categories: CategoryOpt[]) {
  const byCode = new Map(variants.map((v) => [v.code, v]));
  const variant = (s: string | undefined) => (s ? byCode.get(normCode(s)) : undefined);
  const category = (s: string | undefined) => {
    const t = (s ?? "").trim().toLowerCase();
    if (!t) return undefined;
    return categories.find((c) => c.name.toLowerCase() === t) ?? categories.find((c) => c.name.toLowerCase().startsWith(t));
  };
  return { variant, category };
}

const fmt = (n: number, money?: boolean) =>
  !n ? "" : money ? "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : n.toLocaleString("en-IN");

/**
 * Spreadsheet-style entry grid.
 * Arrows / Enter / Tab move between cells, typing replaces the cell, paste a block copied
 * from Excel to fill many cells, Ctrl+D copies the cell above. A blank row is always kept at the end.
 */
export function EntryGrid({
  cols,
  rows: rowsIn,
  onChange,
  variants,
  categories,
  derive,
  minRows = 1,
}: {
  cols: GridCol[];
  rows: GridRow[];
  onChange: (rows: GridRow[]) => void;
  variants: VariantOpt[];
  categories: CategoryOpt[];
  /** Called after a cell changes; may fill other cells (e.g. category, rate). */
  derive?: (row: GridRow, key: string, prev: GridRow | undefined) => GridRow;
  minRows?: number;
}) {
  // Always show at least minRows lines, like an empty sheet.
  const rows = rowsIn.length >= minRows ? rowsIn : [...rowsIn, ...Array.from({ length: minRows - rowsIn.length }, blankRow)];
  const box = useRef<HTMLDivElement>(null);
  const tabStart = useRef<number | null>(null);
  const { variant, category } = useMemo(() => makeLookups(variants, categories), [variants, categories]);
  const variantOpts = useMemo(() => variants.map((v) => ({ value: v.code, hint: v.colour })), [variants]);
  const categoryOpts = useMemo(() => categories.map((c) => ({ value: c.name })), [categories]);
  const editable = cols.map((c, i) => (c.kind === "calc" ? -1 : i)).filter((i) => i >= 0);

  const normalise = (list: GridRow[]) => {
    const out = [...list];
    while (out.length > minRows && isBlank(out[out.length - 1]) && isBlank(out[out.length - 2] ?? { x: "1" })) out.pop();
    if (!out.length || !isBlank(out[out.length - 1])) out.push(blankRow());
    while (out.length < minRows) out.push(blankRow());
    return out;
  };

  const setCell = (r: number, key: string, value: string) => {
    const next = [...rows];
    let row = { ...(next[r] ?? {}), [key]: value };
    if (derive) row = derive(row, key, next[r - 1]);
    next[r] = row;
    onChange(normalise(next));
  };

  const focus = (r: number, c: number) => {
    const find = () => box.current?.querySelector<HTMLInputElement>(`[data-cell="${r}:${c}"]`);
    // Move at once so fast typing lands in the right cell; wait a frame only for a row that is still being added.
    const el = find();
    if (el) el.focus();
    else requestAnimationFrame(() => find()?.focus());
  };

  const move = (r: number, c: number, dr: number, dc: number) => {
    const pos = editable.indexOf(c);
    let nc = c;
    if (dc) nc = editable[Math.min(Math.max(pos + dc, 0), editable.length - 1)];
    const nr = Math.max(0, r + dr);
    if (nr >= rows.length) onChange(normalise([...rows, blankRow()]));
    focus(nr, nc);
  };

  const sanitise = (kind: GridCol["kind"], v: string) => {
    if (kind === "int") return v.replace(/[^\d]/g, "").slice(0, 6);
    if (kind === "decimal") return v.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 10);
    return v;
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) => {
    const el = e.currentTarget;
    const all = el.selectionStart === 0 && el.selectionEnd === el.value.length;
    const atStart = el.selectionStart === 0 && el.selectionEnd === 0;
    const atEnd = el.selectionStart === el.value.length;
    if (e.key === "Tab") {
      if (tabStart.current === null) tabStart.current = c;
      return; // native tab order follows the cells
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const back = tabStart.current ?? c;
      tabStart.current = null;
      move(r, back, 1, 0);
      return;
    }
    if (e.key === "ArrowDown" && !e.altKey) {
      e.preventDefault();
      tabStart.current = null;
      move(r, c, 1, 0);
    } else if (e.key === "ArrowUp" && !e.altKey) {
      e.preventDefault();
      tabStart.current = null;
      move(r, c, -1, 0);
    } else if (e.key === "ArrowLeft" && (all || atStart)) {
      e.preventDefault();
      tabStart.current = null;
      move(r, c, 0, -1);
    } else if (e.key === "ArrowRight" && (all || atEnd)) {
      e.preventDefault();
      tabStart.current = null;
      move(r, c, 0, 1);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && r > 0) {
      e.preventDefault();
      setCell(r, cols[c].key, rows[r - 1]?.[cols[c].key] ?? "");
    }
  };

  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>, r: number, c: number) => {
    const text = e.clipboardData.getData("text/plain");
    if (!/[\t\n]/.test(text.trim())) return; // single value: normal paste
    e.preventDefault();
    const lines = text.replace(/\r/g, "").replace(/\n$/, "").split("\n");
    const next = [...rows];
    const start = editable.indexOf(c);
    lines.forEach((line, i) => {
      const cells = line.split("\t");
      let row = { ...(next[r + i] ?? {}) };
      cells.forEach((v, j) => {
        const ci = editable[start + j];
        if (ci === undefined) return;
        const col = cols[ci];
        row[col.key] = sanitise(col.kind, v.trim());
        if (derive) row = derive(row, col.key, next[r + i - 1]);
      });
      next[r + i] = row;
    });
    onChange(normalise(next));
  };

  const sums = useMemo(() => {
    const s: Record<string, number> = {};
    for (const c of cols) {
      if (!c.sum) continue;
      s[c.key] = rows.reduce((t, row) => t + Number(c.kind === "calc" ? c.calc?.(row) || 0 : row[c.key] || 0), 0);
    }
    return s;
  }, [rows, cols]);

  return (
    <div ref={box} className="xl-wrap" style={{ maxHeight: "calc(100vh - 260px)", minHeight: 160 }}>
      <table className="xl">
        <thead>
          <tr>
            <th className="rn">#</th>
            {cols.map((c) => (
              <th key={c.key} style={{ minWidth: c.width, width: c.width }} className={c.kind === "int" || c.kind === "decimal" || c.kind === "calc" ? "!text-center" : ""}>
                {c.label}
              </th>
            ))}
            <th className="w-8" />
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r}>
              <td className="rn">{r + 1}</td>
              {cols.map((c, ci) => {
                if (c.kind === "calc") {
                  const v = c.calc?.(row);
                  return (
                    <td key={c.key} className={`${typeof v === "number" ? "num font-semibold" : String(v).startsWith("⚠") ? "bg-red-50 text-xs font-medium text-red-700" : "text-muted"} bg-[#FCFCFD]`}>
                      {typeof v === "number" ? fmt(v, c.money) : v}
                    </td>
                  );
                }
                const value = row[c.key] ?? "";
                const bad =
                  !!value.trim() &&
                  ((c.kind === "variant" && !variant(value)) || (c.kind === "category" && !category(value)));
                const numeric = c.kind === "int" || c.kind === "decimal";
                return (
                  <td key={c.key} className="gtd">
                    {c.kind === "variant" || c.kind === "category" ? (
                      <ComboInput
                        data-cell={`${r}:${ci}`}
                        value={value}
                        options={c.kind === "variant" ? variantOpts : categoryOpts}
                        title={bad ? (c.kind === "variant" ? "This design / colour is not in the list" : "Unknown category") : undefined}
                        className={`gcell ${bad ? "bad" : ""}`}
                        onFocus={(e) => e.currentTarget.select()}
                        onMouseDown={() => (tabStart.current = null)}
                        onValueChange={(v) => setCell(r, c.key, v)}
                        onBlur={(e) => {
                          // Tidy codes and names so the sheet reads cleanly.
                          const hit = c.kind === "variant" ? variant(e.target.value)?.code : category(e.target.value)?.name;
                          if (hit && hit !== e.target.value) setCell(r, c.key, hit);
                        }}
                        onKeyDown={(e) => onKey(e, r, ci)}
                        onPaste={(e) => onPaste(e, r, ci)}
                      />
                    ) : (
                      <input
                        data-cell={`${r}:${ci}`}
                        value={value}
                        inputMode={numeric ? (c.kind === "int" ? "numeric" : "decimal") : undefined}
                        autoComplete="off"
                        className={`gcell ${numeric ? "text-center tabular-nums" : ""}`}
                        onFocus={(e) => e.currentTarget.select()}
                        onMouseDown={() => (tabStart.current = null)}
                        onChange={(e) => setCell(r, c.key, sanitise(c.kind, e.target.value))}
                        onKeyDown={(e) => onKey(e, r, ci)}
                        onPaste={(e) => onPaste(e, r, ci)}
                      />
                    )}
                  </td>
                );
              })}
              <td className="text-center">
                {!isBlank(row) && (
                  <button
                    type="button"
                    tabIndex={-1}
                    title="Remove row"
                    onClick={() => onChange(normalise(rows.filter((_, i) => i !== r)))}
                    className="rounded p-1 text-muted hover:bg-red-50 hover:text-red-600"
                  >
                    <Icon name="x" size={14} />
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td className="rn">Σ</td>
            {cols.map((c, i) => (
              <td key={c.key} className={c.sum ? "num" : ""}>
                {c.sum ? fmt(sums[c.key], c.money) || "0" : i === 0 ? "Total" : ""}
              </td>
            ))}
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

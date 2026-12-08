"use client";

import { useMemo, useState } from "react";
import { ActionForm, SubmitButton } from "./ActionForm";
import { allocate } from "@/app/actions/dispatch";
import { fmtDate } from "@/lib/dates";

export type AllocRow = {
  id: number;
  item: string; // variant:category:size
  code: string;
  colour: string | null;
  category: string;
  size: number;
  customer: string;
  order_no: string;
  order_date: string;
  need: number; // reserve mode: still to reserve; release mode: reserved & not dispatched
  free: number;
};

/** Oldest orders first, as long as free stock lasts. */
function fifo(rows: AllocRow[]) {
  const left = new Map<string, number>();
  const out: Record<number, string> = {};
  for (const r of rows) {
    if (!left.has(r.item)) left.set(r.item, r.free);
    const give = Math.min(r.need, left.get(r.item)!);
    if (give > 0) out[r.id] = String(give);
    left.set(r.item, left.get(r.item)! - Math.max(give, 0));
  }
  return out;
}

export function AllocateTable({ rows, mode }: { rows: AllocRow[]; mode: "reserve" | "release" }) {
  const [vals, setVals] = useState<Record<number, string>>(() => (mode === "reserve" ? fifo(rows) : {}));
  const used = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.item, (m.get(r.item) ?? 0) + Number(vals[r.id] || 0));
    return m;
  }, [rows, vals]);
  const moves = rows.filter((r) => Number(vals[r.id] || 0) > 0).map((r) => ({ id: r.id, q: Number(vals[r.id]) * (mode === "reserve" ? 1 : -1) }));
  const total = moves.reduce((t, m) => t + Math.abs(m.q), 0);

  let lastItem = "";
  return (
    <ActionForm action={allocate} className="space-y-3">
      <input type="hidden" name="moves" value={JSON.stringify(moves)} />
      <div className="flex flex-wrap items-center gap-2">
        {mode === "reserve" && (
          <button type="button" className="btn-secondary btn-sm" onClick={() => setVals(fifo(rows))}>
            Fill: oldest orders first
          </button>
        )}
        {mode === "release" && (
          <button type="button" className="btn-secondary btn-sm" onClick={() => setVals(Object.fromEntries(rows.map((r) => [r.id, String(r.need)])))}>
            Release all
          </button>
        )}
        <button type="button" className="btn-ghost btn-sm" onClick={() => setVals({})}>
          Clear
        </button>
        <span className="ml-auto text-sm text-muted">
          {mode === "reserve" ? "Reserving" : "Releasing"} <b className="text-ink">{total}</b> pcs
        </span>
      </div>
      <div className="xl-wrap" style={{ maxHeight: "calc(100vh - 300px)" }}>
        <table className="xl">
          <thead>
            <tr>
              <th>Design</th>
              <th>Colour</th>
              <th>Category</th>
              <th className="!text-center">Size</th>
              <th className="!text-right">{mode === "reserve" ? "Free stock" : ""}</th>
              <th>Customer</th>
              <th>Order</th>
              <th>Date</th>
              <th className="!text-right">{mode === "reserve" ? "Needs" : "Reserved"}</th>
              <th className="!text-center">{mode === "reserve" ? "Reserve now" : "Release"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const first = r.item !== lastItem;
              lastItem = r.item;
              const over = mode === "reserve" && (used.get(r.item) ?? 0) > r.free;
              const v = vals[r.id] ?? "";
              return (
                <tr key={r.id} className={first ? "[&>td]:border-t-grid" : ""}>
                  <td className="font-semibold">{first ? r.code : ""}</td>
                  <td className="text-muted">{first ? r.colour : ""}</td>
                  <td className="text-muted">{first ? r.category : ""}</td>
                  <td className="num !text-center font-semibold">{first ? r.size : ""}</td>
                  <td className={`num ${over ? "font-bold text-red-600" : ""}`}>{first && mode === "reserve" ? (
                      <>
                        {r.free}
                        {(used.get(r.item) ?? 0) > 0 && <span className="ml-1 text-[11px] font-normal text-muted">→ {r.free - (used.get(r.item) ?? 0)} left</span>}
                      </>
                    ) : (
                      ""
                    )}</td>
                  <td>{r.customer}</td>
                  <td className="text-muted">{r.order_no}</td>
                  <td className="text-muted">{fmtDate(r.order_date)}</td>
                  <td className="num">{r.need}</td>
                  <td className="gtd w-24">
                    <input
                      value={v}
                      inputMode="numeric"
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => {
                        const n = e.target.value.replace(/\D/g, "");
                        setVals((s) => ({ ...s, [r.id]: n === "" ? "" : String(Math.min(Number(n), r.need)) }));
                      }}
                      className={`gcell text-center font-semibold ${v ? (mode === "reserve" ? "bg-sky-50 text-sky-800" : "bg-amber-50 text-amber-800") : ""}`}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <SubmitButton>{mode === "reserve" ? `Reserve ${total} pcs — mark dispatch pending` : `Release ${total} pcs to stock`}</SubmitButton>
    </ActionForm>
  );
}

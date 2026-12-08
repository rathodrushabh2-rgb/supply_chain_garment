"use client";

import { useMemo, useState } from "react";
import { ActionForm, SubmitButton } from "./ActionForm";
import { EntryGrid, makeLookups, type CategoryOpt, type GridCol, type GridRow, type VariantOpt } from "./EntryGrid";
import { rowTotal, sizeGridCols } from "./OrderForm";
import { VendorInput } from "./VendorInput";
import { receiveStitch, saveStitchOrder } from "@/app/actions/production";
import { addDaysSkipSundays, fmtDate } from "@/lib/dates";

type ClothOpt = { id: number; label: string; left: Record<string, number> };

export function StitchForm({
  slip,
  initialRows,
  tailors,
  clothOrders,
  variants,
  categories,
}: {
  slip: { id?: number; slip_no: string; issue_date: string; days: number | null; tailor?: string; cloth_order_id?: number | null; notes?: string | null };
  initialRows?: GridRow[];
  tailors: { id: number; name: string }[];
  clothOrders: ClothOpt[];
  variants: VariantOpt[];
  categories: CategoryOpt[];
}) {
  const [rows, setRows] = useState<GridRow[]>(initialRows?.length ? [...initialRows, {}] : [{}]);
  const [date, setDate] = useState(slip.issue_date);
  const [days, setDays] = useState(slip.days === null ? "" : String(slip.days));
  const [cloth, setCloth] = useState(slip.cloth_order_id ? String(slip.cloth_order_id) : "");
  const { variant, category } = useMemo(() => makeLookups(variants, categories), [variants, categories]);
  const left = clothOrders.find((c) => String(c.id) === cloth)?.left;
  const due = days !== "" ? addDaysSkipSundays(date, Number(days)) : null;

  const cols: GridCol[] = [
    { key: "code", label: "Design", kind: "variant", width: 96, placeholder: "2972/1" },
    { key: "colour", label: "Colour", kind: "calc", width: 90, calc: (r) => variant(r.code)?.colour ?? "" },
    { key: "category", label: "Category", kind: "category", width: 110 },
    ...sizeGridCols(),
    { key: "total", label: "Total", kind: "calc", width: 56, sum: true, calc: rowTotal },
    ...(left
      ? ([
          {
            key: "left",
            label: "Cloth pcs",
            kind: "calc",
            width: 72,
            calc: (r: GridRow) => {
              const v = variant(r.code);
              const c = category(r.category);
              return v && c ? (left[`${v.id}:${c.id}`] ?? 0) : "";
            },
          },
        ] as GridCol[])
      : []),
  ];
  const derive = (r: GridRow, key: string, prev?: GridRow) => {
    if (key !== "code" || r.category) return r;
    const v = variant(r.code);
    return { ...r, category: categories.find((c) => c.id === v?.catId)?.name ?? prev?.category ?? "" };
  };

  return (
    <ActionForm action={saveStitchOrder} className="space-y-3">
      {slip.id && <input type="hidden" name="id" value={slip.id} />}
      <input type="hidden" name="rows" value={JSON.stringify(rows)} />
      <div className="card-pad grid gap-3 sm:grid-cols-12">
        <div className="sm:col-span-2">
          <label className="label">Slip no</label>
          <input name="slip_no" defaultValue={slip.slip_no} className="input" />
        </div>
        <div className="sm:col-span-3">
          <VendorInput name="tailor" label="Tailor / master" vendors={tailors} defaultName={slip.tailor} required kindLabel="tailor" />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Given on</label>
          <input name="issue_date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" required />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Return in (days)</label>
          <input name="days" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} className="input" inputMode="numeric" required placeholder="e.g. 7" />
        </div>
        <div className="flex items-end pb-2 text-sm sm:col-span-3">
          {due ? (
            <span>
              Due <b>{fmtDate(due)}</b> <span className="text-muted">(Sundays not counted)</span>
            </span>
          ) : (
            <span className="text-muted">Due date is worked out from the days.</span>
          )}
        </div>
        <div className="sm:col-span-5">
          <label className="label">From cloth order (optional)</label>
          <select name="cloth_order_id" value={cloth} onChange={(e) => setCloth(e.target.value)} className="input">
            <option value="">— none —</option>
            {clothOrders.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-7">
          <label className="label">Notes</label>
          <input name="notes" defaultValue={slip.notes ?? ""} className="input" />
        </div>
      </div>
      <EntryGrid cols={cols} rows={rows} onChange={setRows} variants={variants} categories={categories} derive={derive} minRows={4} />
      <div className="flex items-center gap-3">
        <SubmitButton>{slip.id ? "Save changes" : "Save stitch order"}</SubmitButton>
        <span className="text-sm text-muted">
          <b className="text-ink">{rows.reduce((t, r) => t + rowTotal(r), 0)}</b> pcs
        </span>
      </div>
    </ActionForm>
  );
}

export function ReceiveForm({ id, initialRows, today, variants, categories }: { id: number; initialRows: GridRow[]; today: string; variants: VariantOpt[]; categories: CategoryOpt[] }) {
  const [rows, setRows] = useState<GridRow[]>([...initialRows, {}]);
  const { variant } = useMemo(() => makeLookups(variants, categories), [variants, categories]);
  const cols: GridCol[] = [
    { key: "code", label: "Design", kind: "variant", width: 96 },
    { key: "colour", label: "Colour", kind: "calc", width: 90, calc: (r) => variant(r.code)?.colour ?? "" },
    { key: "category", label: "Category", kind: "category", width: 110 },
    ...sizeGridCols(),
    { key: "total", label: "Total", kind: "calc", width: 56, sum: true, calc: rowTotal },
  ];
  return (
    <ActionForm action={receiveStitch} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="rows" value={JSON.stringify(rows)} />
      <div className="card-pad flex flex-wrap items-end gap-3">
        <div>
          <label className="label">Received on</label>
          <input name="received_date" type="date" defaultValue={today} className="input" required />
        </div>
        <div className="min-w-[240px] flex-1">
          <label className="label">Notes</label>
          <input name="notes" className="input" />
        </div>
        <button type="button" className="btn-ghost" onClick={() => setRows([{}])}>
          Clear all
        </button>
      </div>
      <p className="text-sm text-muted">Filled with everything still pending. Change the numbers to what actually came back.</p>
      <EntryGrid cols={cols} rows={rows} onChange={setRows} variants={variants} categories={categories} />
      <div className="flex items-center gap-3">
        <SubmitButton>Save received pieces</SubmitButton>
        <span className="text-sm text-muted">
          <b className="text-ink">{rows.reduce((t, r) => t + rowTotal(r), 0)}</b> pcs
        </span>
      </div>
    </ActionForm>
  );
}

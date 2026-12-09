"use client";

import { useMemo, useState } from "react";
import { ActionForm, SubmitButton } from "./ActionForm";
import { EntryGrid, makeLookups, type CategoryOpt, type GridCol, type GridRow, type VariantOpt } from "./EntryGrid";
import { VendorInput } from "./VendorInput";
import { saveClothOrder } from "@/app/actions/production";
import { addDaysSkipSundays, fmtDate } from "@/lib/dates";
import type { Cover } from "@/lib/queries";

type Vendor = { id: number; name: string };

export function ClothForm({
  order,
  initialRows,
  clothVendors,
  designVendors,
  variants,
  categories,
  cover = [],
}: {
  order: { id?: number; order_no: string; order_date: string; cloth_vendor?: string; design_vendor?: string; fabric?: string | null; job_no?: string | null; challan_no?: string | null; notes?: string | null };
  initialRows?: GridRow[];
  clothVendors: Vendor[];
  designVendors: Vendor[];
  variants: VariantOpt[];
  categories: CategoryOpt[];
  /** Customer orders not yet covered by cloth, per design colour + category. */
  cover?: Cover[];
}) {
  const lookups = useMemo(() => makeLookups(variants, categories), [variants, categories]);
  const coverMap = useMemo(() => new Map(cover.map((c) => [c.key, c])), [cover]);
  const coverFor = (r: GridRow) => {
    const v = lookups.variant(r.code);
    const c = lookups.category(r.category);
    return v && c ? coverMap.get(`${v.id}:${c.id}`) : undefined;
  };
  // A new row gets "pieces planned" = orders not yet covered by cloth.
  const withPcs = (r: GridRow): GridRow => {
    const c = coverFor(r);
    return c && c.short > 0 && !r.pcs ? { ...r, pcs: String(c.short) } : r;
  };
  const [rows, setRows] = useState<GridRow[]>(() => (initialRows?.length ? [...initialRows.map((r) => (order.id ? r : withPcs(r))), {}] : [{}]));
  const [sent, setSent] = useState(false);
  const [date, setDate] = useState(order.order_date);
  const [days, setDays] = useState("");
  const { variant } = lookups;
  const cols: GridCol[] = [
    { key: "code", label: "Design", kind: "variant", width: 100 },
    { key: "colour", label: "Colour", kind: "calc", width: 110, calc: (r) => variant(r.code)?.colour ?? "" },
    { key: "category", label: "Category", kind: "category", width: 136 },
    { key: "meters", label: "Metres", kind: "decimal", width: 90, sum: true },
    { key: "pcs", label: "Pieces planned", kind: "int", width: 110, sum: true },
    { key: "pending", label: "Orders pending", kind: "calc", width: 110, sum: true, calc: (r) => coverFor(r)?.pending ?? (r.code ? 0 : "") },
    { key: "short", label: "Not covered by cloth", kind: "calc", width: 140, sum: true, calc: (r) => coverFor(r)?.short ?? (r.code ? 0 : "") },
  ];
  const derive = (r: GridRow, key: string, prev?: GridRow) => {
    let out = r;
    if (key === "code" && !r.category) {
      const v = variant(r.code);
      out = { ...r, category: categories.find((c) => c.id === v?.catId)?.name ?? prev?.category ?? "" };
    }
    return key === "code" || key === "category" ? withPcs(out) : out;
  };
  const uncovered = cover.filter((c) => c.short > 0);
  const useCover = (list: Cover[]) => {
    const next = rows.filter((r) => Object.values(r).some((v) => v && String(v).trim()));
    for (const c of list) {
      const i = next.findIndex((r) => coverFor(r)?.key === c.key);
      if (i >= 0) next[i] = { ...next[i], pcs: String(c.short) };
      else next.push({ code: c.code, category: c.category, pcs: String(c.short) });
    }
    setRows([...next, {}]);
  };
  const due = sent && days && /^\d+$/.test(days) ? addDaysSkipSundays(date, Number(days)) : null;

  return (
    <ActionForm action={saveClothOrder} className="space-y-3">
      {order.id && <input type="hidden" name="id" value={order.id} />}
      <input type="hidden" name="rows" value={JSON.stringify(rows)} />
      <div className="card-pad grid gap-3 sm:grid-cols-12">
        <div className="sm:col-span-2">
          <label className="label">Order / bill no</label>
          <input name="order_no" defaultValue={order.order_no} className="input" />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Date</label>
          <input name="order_date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" required />
        </div>
        <div className="sm:col-span-4">
          <VendorInput name="cloth_vendor" label="Cloth vendor" vendors={clothVendors} defaultName={order.cloth_vendor} required kindLabel="cloth vendor" />
        </div>
        <div className="sm:col-span-4">
          <label className="label">Fabric</label>
          <input name="fabric" defaultValue={order.fabric ?? ""} className="input" placeholder="e.g. Gucci silk" />
        </div>
        <div className="sm:col-span-4">
          <VendorInput name="design_vendor" label="Cloth goes to (design vendor)" vendors={designVendors} defaultName={order.design_vendor} kindLabel="design vendor" />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Job no</label>
          <input name="job_no" defaultValue={order.job_no ?? ""} className="input" />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Challan no</label>
          <input name="challan_no" defaultValue={order.challan_no ?? ""} className="input" />
        </div>
        <div className="sm:col-span-4">
          <label className="label">Notes</label>
          <input name="notes" defaultValue={order.notes ?? ""} className="input" />
        </div>
        {!order.id && (
          <div className="flex flex-wrap items-center gap-3 sm:col-span-12">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" name="sent" checked={sent} onChange={(e) => setSent(e.target.checked)} /> Cloth already reached the designer
            </label>
            {sent && (
              <>
                <label className="flex items-center gap-2 text-sm">
                  Design ready in
                  <input name="design_days" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} className="input w-16" inputMode="numeric" />
                  days
                </label>
                {due && <span className="text-sm text-muted">→ due <b className="text-ink">{fmtDate(due)}</b> (Sundays skipped)</span>}
              </>
            )}
          </div>
        )}
      </div>
      {uncovered.length > 0 && (
        <details open className="card overflow-hidden border-amber-200">
          <summary className="flex cursor-pointer flex-wrap items-center gap-2 bg-amber-50 px-4 py-2.5">
            <span className="h2 text-amber-900">Customer orders not yet covered by cloth</span>
            <span className="text-xs text-amber-800">pending orders − cloth already ordered − stock</span>
            <button
              type="button"
              className="btn-secondary btn-sm ml-auto"
              onClick={(e) => {
                e.preventDefault();
                useCover(uncovered);
              }}
            >
              Use all {uncovered.length > 1 ? `(${uncovered.length})` : ""}
            </button>
          </summary>
          <div className="max-h-64 overflow-auto">
            <table className="xl">
              <thead>
                <tr>
                  <th>Design</th>
                  <th>Colour</th>
                  <th>Category</th>
                  <th className="!text-right">Orders pending</th>
                  <th className="!text-right">Not covered</th>
                  <th>For (oldest order first)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {uncovered.map((c) => (
                  <tr key={c.key}>
                    <td className="font-semibold">{c.code}</td>
                    <td className="text-muted">{c.colour}</td>
                    <td className="text-muted">{c.category}</td>
                    <td className="num">{c.pending}</td>
                    <td className="num font-semibold">{c.short}</td>
                    <td className="max-w-[360px] truncate text-muted" title={c.customers}>
                      {c.customers}
                    </td>
                    <td className="text-center">
                      <button type="button" className="link text-xs" onClick={() => useCover([c])}>
                        Use
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      <EntryGrid cols={cols} rows={rows} onChange={setRows} variants={variants} categories={categories} derive={derive} minRows={4} />
      <SubmitButton>{order.id ? "Save changes" : "Save cloth order"}</SubmitButton>
    </ActionForm>
  );
}

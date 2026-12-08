"use client";

import { useMemo, useState } from "react";
import { ActionForm, SubmitButton } from "./ActionForm";
import { EntryGrid, makeLookups, type CategoryOpt, type GridCol, type GridRow, type VariantOpt } from "./EntryGrid";
import { VendorInput } from "./VendorInput";
import { saveClothOrder } from "@/app/actions/production";
import { addDaysSkipSundays, fmtDate } from "@/lib/dates";

type Vendor = { id: number; name: string };

export function ClothForm({
  order,
  initialRows,
  clothVendors,
  designVendors,
  variants,
  categories,
}: {
  order: { id?: number; order_no: string; order_date: string; cloth_vendor?: string; design_vendor?: string; fabric?: string | null; job_no?: string | null; challan_no?: string | null; notes?: string | null };
  initialRows?: GridRow[];
  clothVendors: Vendor[];
  designVendors: Vendor[];
  variants: VariantOpt[];
  categories: CategoryOpt[];
}) {
  const [rows, setRows] = useState<GridRow[]>(initialRows?.length ? [...initialRows, {}] : [{}]);
  const [sent, setSent] = useState(false);
  const [date, setDate] = useState(order.order_date);
  const [days, setDays] = useState("");
  const { variant } = useMemo(() => makeLookups(variants, categories), [variants, categories]);
  const cols: GridCol[] = [
    { key: "code", label: "Design", kind: "variant", width: 100, placeholder: "2972/1" },
    { key: "colour", label: "Colour", kind: "calc", width: 110, calc: (r) => variant(r.code)?.colour ?? "" },
    { key: "category", label: "Category", kind: "category", width: 120 },
    { key: "meters", label: "Metres", kind: "decimal", width: 90, sum: true },
    { key: "pcs", label: "Pieces planned", kind: "int", width: 110, sum: true },
  ];
  const derive = (r: GridRow, key: string, prev?: GridRow) => {
    if (key !== "code" || r.category) return r;
    const v = variant(r.code);
    return { ...r, category: categories.find((c) => c.id === v?.catId)?.name ?? prev?.category ?? "" };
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
      <EntryGrid cols={cols} rows={rows} onChange={setRows} variants={variants} categories={categories} derive={derive} minRows={4} />
      <SubmitButton>{order.id ? "Save changes" : "Save cloth order"}</SubmitButton>
    </ActionForm>
  );
}

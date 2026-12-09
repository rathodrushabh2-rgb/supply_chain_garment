"use client";

import { useMemo, useState } from "react";
import { ActionForm, SubmitButton } from "./ActionForm";
import { EntryGrid, makeLookups, type CategoryOpt, type GridCol, type GridRow, type VariantOpt } from "./EntryGrid";
import { rowTotal, sizeGridCols } from "./OrderForm";
import { adjustStock } from "@/app/actions/production";

export function StockAdjustForm({ variants, categories, admin }: { variants: VariantOpt[]; categories: CategoryOpt[]; admin: boolean }) {
  const [rows, setRows] = useState<GridRow[]>([{}]);
  const { variant } = useMemo(() => makeLookups(variants, categories), [variants, categories]);
  const cols: GridCol[] = [
    { key: "code", label: "Design", kind: "variant", width: 96, placeholder: "2972/1" },
    { key: "colour", label: "Colour", kind: "calc", width: 90, calc: (r) => variant(r.code)?.colour ?? "" },
    { key: "category", label: "Category", kind: "category", width: 136 },
    ...sizeGridCols(),
    { key: "total", label: "Total", kind: "calc", width: 56, sum: true, calc: rowTotal },
  ];
  const derive = (r: GridRow, key: string, prev?: GridRow) => {
    if (key !== "code" || r.category) return r;
    const v = variant(r.code);
    return { ...r, category: categories.find((c) => c.id === v?.catId)?.name ?? prev?.category ?? "" };
  };
  return (
    <ActionForm action={adjustStock} className="space-y-3">
      <input type="hidden" name="rows" value={JSON.stringify(rows)} />
      <div className="card-pad flex flex-wrap items-end gap-3">
        <div>
          <label className="label">Type</label>
          <select name="reason" className="input">
            <option value="opening">Opening stock</option>
            <option value="adjust">Correction</option>
          </select>
        </div>
        <div>
          <label className="label">Add or remove</label>
          <select name="sign" className="input" disabled={!admin}>
            <option value="plus">Add pieces</option>
            {admin && <option value="minus">Remove pieces (damaged / count correction)</option>}
          </select>
        </div>
        <div className="min-w-[240px] flex-1">
          <label className="label">Note</label>
          <input name="note" className="input" placeholder="e.g. stock count 1 Dec" />
        </div>
      </div>
      <EntryGrid cols={cols} rows={rows} onChange={setRows} variants={variants} categories={categories} derive={derive} minRows={5} />
      <SubmitButton>Save stock</SubmitButton>
    </ActionForm>
  );
}

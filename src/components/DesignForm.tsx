"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "./ActionForm";
import { saveDesign } from "@/app/actions/masters";
import type { CategoryOpt } from "./EntryGrid";

type V = { id?: number | null; no: number; colour: string };
type D = { id?: number; design_no?: number; name?: string | null; fabric?: string | null; category_id?: number | null; notes?: string | null };

export function DesignForm({
  d = {},
  variants: initial = [],
  nextNo,
  categories,
  rates,
  admin,
}: {
  d?: D;
  variants?: V[];
  nextNo?: number;
  categories: CategoryOpt[];
  rates?: Record<number, number>;
  admin: boolean;
}) {
  const [variants, setVariants] = useState<V[]>(initial.length ? initial : [{ no: 1, colour: "" }]);
  const [designNo, setDesignNo] = useState(String(d.design_no ?? nextNo ?? ""));
  const fixed = new Set(initial.map((v) => v.no)); // existing colours keep their number
  // What is typed in the "No. of colours" box (may be empty while editing).
  const [countText, setCountText] = useState(String(initial.length || 1));

  const setCount = (n: number) => {
    if (!Number.isInteger(n) || n < 1 || n > 99) return;
    setVariants((vs) => {
      const keep = vs.slice(0, Math.max(n, initial.length));
      for (let i = keep.length; i < n; i++) keep.push({ no: (keep[keep.length - 1]?.no ?? 0) + 1, colour: "" });
      return keep;
    });
  };

  return (
    <ActionForm action={saveDesign} className="space-y-5">
      {d.id && <input type="hidden" name="id" value={d.id} />}
      <input type="hidden" name="variants" value={JSON.stringify(variants)} />
      <div className="grid gap-3 sm:grid-cols-6">
        <div>
          <label className="label">Design no *</label>
          <input name="design_no" value={designNo} onChange={(e) => setDesignNo(e.target.value.replace(/\D/g, ""))} className="input text-lg font-bold" inputMode="numeric" required />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Name / description</label>
          <input name="name" defaultValue={d.name ?? ""} className="input" placeholder="e.g. Mirror work jacket" />
        </div>
        <div>
          <label className="label">Fabric</label>
          <input name="fabric" defaultValue={d.fabric ?? ""} className="input" placeholder="e.g. Gucci silk" />
        </div>
        <div>
          <label className="label">Usual category</label>
          <select name="category_id" defaultValue={d.category_id ?? ""} className="input">
            <option value="">—</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">No. of colours</label>
          <input
            inputMode="numeric"
            value={countText}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => {
              const t = e.target.value.replace(/\D/g, "").slice(0, 2);
              setCountText(t);
              if (t && Number(t) >= Math.max(1, initial.length)) setCount(Number(t));
            }}
            onBlur={() => setCountText(String(variants.length))}
            className="input"
          />
        </div>
      </div>

      <div>
        <p className="label">Colours</p>
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {variants.map((v, i) => (
            <div key={i} className="flex items-center overflow-hidden rounded-lg border border-grid bg-white focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100">
              <span className="flex h-9 items-center whitespace-nowrap bg-ground px-2.5 text-sm font-bold tabular-nums">
                {designNo || "…"}/{v.no}
              </span>
              <input
                value={v.colour}
                onChange={(e) => setVariants((vs) => vs.map((x, j) => (j === i ? { ...x, colour: e.target.value } : x)))}
                placeholder="Colour (e.g. BLUE)"
                className="h-9 min-w-0 flex-1 px-2.5 text-sm uppercase outline-none"
              />
              {!fixed.has(v.no) && variants.length > 1 && (
                <button type="button" className="px-2 text-muted hover:text-red-600" onClick={() => {
                    setVariants((vs) => vs.filter((_, j) => j !== i));
                    setCountText(String(variants.length - 1));
                  }}
                  title="Remove"
                >
                  ×
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            className="btn-secondary h-9 border-dashed"
            onClick={() => {
              setCount(variants.length + 1);
              setCountText(String(variants.length + 1));
            }}
          >
            + Colour
          </button>
        </div>
      </div>

      {admin && (
        <div>
          <p className="label">Selling rate per piece (₹)</p>
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {categories.map((c) => (
              <label key={c.id} className="flex items-center overflow-hidden rounded-lg border border-grid bg-white">
                <span className="flex h-9 items-center bg-ground px-2.5 text-xs font-semibold text-muted">{c.name}</span>
                <input name={`rate_${c.id}`} defaultValue={rates?.[c.id] ?? ""} inputMode="decimal" className="h-9 min-w-0 flex-1 px-2.5 text-right text-sm tabular-nums outline-none" placeholder="—" />
              </label>
            ))}
          </div>
        </div>
      )}

      <div>
        <label className="label">Notes</label>
        <input name="notes" defaultValue={d.notes ?? ""} className="input" />
      </div>

      <div className="flex flex-wrap gap-2">
        <SubmitButton>{d.id ? "Save design" : "Create design"}</SubmitButton>
        {!d.id && (
          <SubmitButton className="btn-secondary" name="next" value="new">
            Create & add next
          </SubmitButton>
        )}
      </div>
    </ActionForm>
  );
}

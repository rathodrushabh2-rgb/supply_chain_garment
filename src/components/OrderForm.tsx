"use client";

import { useMemo, useState } from "react";
import { ActionForm, SubmitButton } from "./ActionForm";
import { EntryGrid, makeLookups, type CategoryOpt, type GridCol, type GridRow, type VariantOpt } from "./EntryGrid";
import { saveOrder } from "@/app/actions/orders";
import { SIZES } from "@/lib/sizes";

type Customer = { id: number; name: string; city: string | null };

export const rowTotal = (r: GridRow) => SIZES.reduce((t, s) => t + Number(r["s" + s] || 0), 0);

export function sizeGridCols(): GridCol[] {
  return SIZES.map((s) => ({ key: "s" + s, label: String(s), kind: "int" as const, width: 46, sum: true, shade: true }));
}

export function OrderForm({
  order,
  initialRows,
  customers,
  variants,
  categories,
  rates,
  admin,
}: {
  order: { id?: number; order_no: string; order_date: string; customer_id?: number | null; customer?: string; notes?: string | null };
  initialRows?: GridRow[];
  customers: Customer[];
  variants: VariantOpt[];
  categories: CategoryOpt[];
  rates: Record<string, number>;
  admin: boolean;
}) {
  const [rows, setRows] = useState<GridRow[]>(initialRows?.length ? [...initialRows, {}] : [{}]);
  const [customer, setCustomer] = useState(order.customer ?? "");
  const { variant, category } = useMemo(() => makeLookups(variants, categories), [variants, categories]);
  const known = customers.find((c) => c.name.toLowerCase() === customer.trim().toLowerCase());

  const cols: GridCol[] = [
    { key: "code", label: "Design", kind: "variant", width: 96, placeholder: "2972/4" },
    { key: "colour", label: "Colour", kind: "calc", width: 90, calc: (r) => variant(r.code)?.colour ?? "" },
    { key: "category", label: "Category", kind: "category", width: 136 },
    ...sizeGridCols(),
    { key: "total", label: "Total", kind: "calc", width: 56, sum: true, calc: rowTotal },
    ...(admin
      ? ([
          { key: "rate", label: "Rate ₹", kind: "decimal", width: 76 },
          { key: "amount", label: "Amount", kind: "calc", width: 96, sum: true, money: true, calc: (r: GridRow) => rowTotal(r) * Number(r.rate || 0) },
        ] as GridCol[])
      : []),
  ];

  // Fill the obvious: category from the design (or the row above), and the design's rate.
  const derive = (r: GridRow, key: string, prev?: GridRow): GridRow => {
    const out = { ...r };
    if (key === "code") {
      const v = variant(out.code);
      if (v && !out.category) {
        const cat = categories.find((c) => c.id === v.catId)?.name ?? prev?.category ?? "";
        out.category = cat;
      }
    }
    if (admin && (key === "code" || key === "category") && !out.rate) {
      const v = variant(out.code);
      const c = category(out.category);
      const rate = v && c ? rates[`${v.designId}:${c.id}`] : undefined;
      if (rate !== undefined) out.rate = String(rate);
    }
    return out;
  };

  const pcs = rows.reduce((t, r) => t + rowTotal(r), 0);
  const amount = rows.reduce((t, r) => t + rowTotal(r) * Number(r.rate || 0), 0);

  return (
    <ActionForm action={saveOrder} className="space-y-3">
      {order.id && <input type="hidden" name="id" value={order.id} />}
      <input type="hidden" name="rows" value={JSON.stringify(rows)} />
      <input type="hidden" name="customer_id" value={known?.id ?? ""} />
      <datalist id="customers">
        {customers.map((c) => (
          <option key={c.id} value={c.name}>
            {c.city ?? ""}
          </option>
        ))}
      </datalist>
      <div className="card-pad grid gap-3 sm:grid-cols-12">
        <div className="sm:col-span-4">
          <label className="label">Customer *</label>
          <input
            name="customer"
            list="customers"
            value={customer}
            onChange={(e) => setCustomer(e.target.value)}
            className="input text-[15px] font-semibold"
            placeholder="Type to search…"
            autoComplete="off"
            autoFocus={!order.id}
            required
          />
          {customer.trim() && !known && <p className="mt-1 text-xs font-medium text-amber-700">New customer — will be added to the list.</p>}
        </div>
        <div className="sm:col-span-2">
          <label className="label">Order no</label>
          <input name="order_no" defaultValue={order.order_no} className="input" />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Date</label>
          <input name="order_date" type="date" defaultValue={order.order_date} className="input" required />
        </div>
        <div className="sm:col-span-4">
          <label className="label">Notes</label>
          <input name="notes" defaultValue={order.notes ?? ""} className="input" placeholder="Delivery by, transport …" />
        </div>
      </div>

      <EntryGrid cols={cols} rows={rows} onChange={setRows} variants={variants} categories={categories} derive={derive} minRows={6} />

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>{order.id ? "Save changes" : "Save order"}</SubmitButton>
        {!order.id && (
          <SubmitButton className="btn-secondary" name="next" value="new">
            Save & next order
          </SubmitButton>
        )}
        <span className="text-sm text-muted">
          <b className="text-ink">{pcs}</b> pcs{admin && amount > 0 && <> · <b className="text-ink">₹{amount.toLocaleString("en-IN")}</b></>}
        </span>
        <span className="ml-auto hidden text-xs text-muted md:block">
          Tab → next cell · Enter → next row · Ctrl+D → copy from above · paste straight from Excel
        </span>
      </div>
    </ActionForm>
  );
}

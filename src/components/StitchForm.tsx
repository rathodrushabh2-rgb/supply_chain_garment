"use client";

import { useMemo, useState } from "react";
import { ActionForm, SubmitButton } from "./ActionForm";
import { EntryGrid, makeLookups, type CategoryOpt, type GridCol, type GridRow, type VariantOpt } from "./EntryGrid";
import { rowTotal, sizeGridCols } from "./OrderForm";
import { VendorInput } from "./VendorInput";
import { receiveStitch, saveStitchOrder } from "@/app/actions/production";
import { addDaysSkipSundays, fmtDate } from "@/lib/dates";
import type { StitchNeed } from "@/lib/queries";
import { SIZES } from "@/lib/sizes";

import type { ClothOpt } from "@/lib/stitchRefs";

/** One suggestion line: what orders still need, and (for a cloth order) what the cloth can make. */
type Sug = { key: string; code: string; colour: string | null; category: string; sizes: Record<number, number>; total: number; cloth?: number; extra: number; customers: string };

export function StitchForm({
  slip,
  initialRows,
  tailors,
  clothOrders,
  variants,
  categories,
  needs = [],
}: {
  slip: { id?: number; slip_no: string; issue_date: string; days: number | null; tailor?: string; cloth_order_id?: number | null; notes?: string | null };
  initialRows?: GridRow[];
  tailors: { id: number; name: string }[];
  clothOrders: ClothOpt[];
  variants: VariantOpt[];
  categories: CategoryOpt[];
  /** Size-wise pieces pending on customer orders (suggestions). */
  needs?: StitchNeed[];
}) {
  const lookups = useMemo(() => makeLookups(variants, categories), [variants, categories]);
  const needMap = useMemo(() => new Map(needs.map((n) => [n.key, n])), [needs]);
  const needFor = (r: GridRow) => {
    const v = lookups.variant(r.code);
    const c = lookups.category(r.category);
    return v && c ? needMap.get(`${v.id}:${c.id}`) : undefined;
  };
  // A row with a design but no sizes yet gets the sizes pending on customer orders.
  const withNeed = (r: GridRow): GridRow => {
    const n = needFor(r);
    if (!n || hasSizes(r)) return r;
    const out = { ...r };
    for (const [size, q] of Object.entries(n.sizes)) out["s" + size] = String(q);
    return out;
  };
  const [rows, setRows] = useState<GridRow[]>(() => (initialRows?.length ? [...initialRows.map(withNeed), {}] : [{}]));
  const [date, setDate] = useState(slip.issue_date);
  const [days, setDays] = useState(slip.days === null ? "" : String(slip.days));
  const [cloth, setCloth] = useState(slip.cloth_order_id ? String(slip.cloth_order_id) : "");
  const { variant, category } = lookups;
  const left = clothOrders.find((c) => String(c.id) === cloth)?.left;
  const due = days !== "" ? addDaysSkipSundays(date, Number(days)) : null;

  // Pieces this slip already had when it was opened for editing (they are not "left" on the cloth any more).
  const original = useMemo(() => {
    const m = new Map<string, number>();
    if (!slip.id) return m;
    for (const r of initialRows ?? []) {
      const v = lookups.variant(r.code);
      const c = lookups.category(r.category);
      if (v && c) m.set(`${v.id}:${c.id}`, (m.get(`${v.id}:${c.id}`) ?? 0) + rowTotal(r));
    }
    return m;
  }, [slip.id, initialRows, lookups]);
  const sameCloth = !!slip.id && String(slip.cloth_order_id ?? "") === cloth;
  /** Pieces the chosen cloth can still make for this design colour (undefined = not on that cloth order). */
  const clothCan = (key: string) => {
    if (!left || left[key] === undefined) return sameCloth && original.has(key) ? original.get(key) : undefined;
    return left[key] + (sameCloth ? original.get(key) ?? 0 : 0);
  };
  const rowKey = (r: GridRow) => {
    const v = lookups.variant(r.code);
    const c = lookups.category(r.category);
    return v && c ? `${v.id}:${c.id}` : "";
  };
  // Giving more than the cloth makes → warn (rows of the same design are added up).
  const givenByKey = new Map<string, { code: string; qty: number }>();
  for (const r of rows) {
    const k = rowKey(r);
    if (!k) continue;
    const e = givenByKey.get(k) ?? { code: lookups.variant(r.code)!.code, qty: 0 };
    e.qty += rowTotal(r);
    givenByKey.set(k, e);
  }
  const overs = left
    ? [...givenByKey.entries()]
        .filter(([k, g]) => g.qty > 0 && g.qty > (clothCan(k) ?? 0))
        .map(([k, g]) => {
          const can = clothCan(k);
          return can === undefined ? `${g.code} is not on this cloth order` : `${g.code}: giving ${g.qty}, cloth makes ${can} (${g.qty - can} more)`;
        })
    : [];

  const cols: GridCol[] = [
    { key: "code", label: "Design", kind: "variant", width: 96 },
    { key: "colour", label: "Colour", kind: "calc", width: 90, calc: (r) => variant(r.code)?.colour ?? "" },
    { key: "category", label: "Category", kind: "category", width: 136 },
    ...sizeGridCols(),
    { key: "total", label: "Total", kind: "calc", width: 56, sum: true, calc: rowTotal },
    { key: "need", label: "Orders need", kind: "calc", width: 76, sum: true, calc: (r) => needFor(r)?.total ?? (r.code ? 0 : "") },
    ...(left
      ? ([
          {
            key: "left",
            label: "Cloth pcs",
            kind: "calc",
            width: 72,
            calc: (r: GridRow) => {
              const k = rowKey(r);
              if (!k) return "";
              const can = clothCan(k);
              const given = givenByKey.get(k)?.qty ?? 0;
              if (can === undefined) return given ? "⚠ not on cloth" : "";
              return given > can ? `⚠ ${can}` : can;
            },
          },
        ] as GridCol[])
      : []),
  ];
  const derive = (r: GridRow, key: string, prev?: GridRow) => {
    let out = r;
    if (key === "code" && !r.category) {
      const v = variant(r.code);
      out = { ...r, category: categories.find((c) => c.id === v?.catId)?.name ?? prev?.category ?? "" };
    }
    return key === "code" || key === "category" ? withNeed(out) : out;
  };

  // Suggestions above the grid: the chosen cloth order's designs (with extra pieces the cloth can make), else everything pending.
  const clothOpt = clothOrders.find((c) => String(c.id) === cloth);
  const sugs: Sug[] = clothOpt
    ? clothOpt.items.map((it) => {
        const n = needMap.get(it.key);
        const pcs = clothOpt.left[it.key] ?? 0;
        return {
          key: it.key,
          code: it.code,
          colour: n?.colour ?? variant(it.code)?.colour ?? null,
          category: it.category,
          sizes: n?.sizes ?? {},
          total: n?.total ?? 0,
          cloth: pcs,
          extra: Math.max(pcs - (n?.total ?? 0), 0),
          customers: n?.customers ?? "",
        };
      })
    : needs.map((n) => ({ ...n, extra: 0 }));

  const keyOf = (r: GridRow) => {
    const v = variant(r.code);
    const c = category(r.category);
    return v && c ? `${v.id}:${c.id}` : "";
  };
  const filled = () => rows.filter((r) => Object.values(r).some((v) => v && String(v).trim()));
  const useSug = (list: Sug[], withExtra: boolean) => {
    const next = filled();
    for (const g of list) {
      const sz = withExtra ? spread(g.sizes, g.extra) : g.sizes;
      const sizes = Object.fromEntries(SIZES.map((s) => ["s" + s, sz[s] ? String(sz[s]) : ""]));
      const i = next.findIndex((r) => keyOf(r) === g.key);
      if (i >= 0) next[i] = { ...next[i], ...sizes };
      else next.push({ code: g.code, category: g.category, ...sizes });
    }
    setRows([...next, {}]);
  };
  // Choosing a cloth order puts its designs in the grid, sized by what orders need.
  const chooseCloth = (v: string) => {
    setCloth(v);
    const opt = clothOrders.find((c) => String(c.id) === v);
    if (!opt) return;
    const next = filled();
    for (const it of opt.items) {
      if (next.some((r) => keyOf(r) === it.key)) continue;
      next.push(withNeed({ code: it.code, category: it.category }));
    }
    setRows([...next, {}]);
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
          <select name="cloth_order_id" value={cloth} onChange={(e) => chooseCloth(e.target.value)} className="input">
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
      {sugs.length > 0 && <SuggestPanel sugs={sugs} onUse={useSug} forCloth={!!clothOpt} />}
      <EntryGrid cols={cols} rows={rows} onChange={setRows} variants={variants} categories={categories} derive={derive} minRows={4} />
      {overs.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <p className="font-semibold">⚠ More pieces than this cloth can make</p>
          <ul className="mt-1 list-disc pl-5">
            {overs.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex items-center gap-3">
        <SubmitButton confirm={overs.length ? `More pieces than this cloth can make:\n\n${overs.join("\n")}\n\nSave anyway?` : undefined}>
          {slip.id ? "Save changes" : "Save stitch order"}
        </SubmitButton>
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
    { key: "category", label: "Category", kind: "category", width: 136 },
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

const hasSizes = (r: GridRow) => SIZES.some((s) => r["s" + s] && String(r["s" + s]).trim() !== "");

/** Adds `extra` pieces across sizes in the same proportion as `base` (or a usual size curve). */
function spread(base: Record<number, number>, extra: number): Record<number, number> {
  const out: Record<number, number> = { ...base };
  if (extra <= 0) return out;
  const has = Object.values(base).some((q) => q > 0);
  const w: Record<number, number> = has ? base : { 36: 1, 38: 2, 40: 2, 42: 2, 44: 1 };
  const tot = Object.values(w).reduce((a, b) => a + b, 0);
  const parts = Object.entries(w).map(([size, q]) => ({ size: Number(size), exact: (extra * q) / tot }));
  let given = 0;
  for (const p of parts) {
    const f = Math.floor(p.exact);
    out[p.size] = (out[p.size] ?? 0) + f;
    given += f;
  }
  parts.sort((a, b) => (b.exact % 1) - (a.exact % 1));
  for (let i = 0; given < extra; i++, given++) out[parts[i % parts.length].size] += 1;
  return out;
}

/** What customer orders still need (and what the cloth can make), with buttons to copy into the slip. */
function SuggestPanel({ sugs, onUse, forCloth }: { sugs: Sug[]; onUse: (s: Sug[], withExtra: boolean) => void; forCloth: boolean }) {
  const used = SIZES.filter((s) => sugs.some((g) => g.sizes[s]));
  const anyExtra = sugs.some((g) => g.extra > 0);
  return (
    <details open className="card overflow-hidden border-amber-200">
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 bg-amber-50 px-4 py-2.5">
        <span className="h2 text-amber-900">{forCloth ? "What this cloth should make" : "Sizes still needed for customer orders"}</span>
        <span className="text-xs text-amber-800">orders waiting − stock − already with tailors</span>
        <span className="ml-auto flex gap-2">
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={(e) => {
              e.preventDefault();
              onUse(sugs.filter((g) => g.total > 0), false);
            }}
          >
            Use orders
          </button>
          {anyExtra && (
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={(e) => {
                e.preventDefault();
                onUse(sugs, true);
              }}
            >
              Use orders + extra
            </button>
          )}
        </span>
      </summary>
      <div className="max-h-72 overflow-auto">
        <table className="xl">
          <thead>
            <tr>
              <th>Design</th>
              <th>Category</th>
              {used.map((s) => (
                <th key={s} className="!text-center">
                  {s}
                </th>
              ))}
              <th className="!text-right">Orders need</th>
              {forCloth && <th className="!text-right">Cloth makes</th>}
              {forCloth && <th className="!text-right">Extra</th>}
              <th>For (oldest order first)</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sugs.map((g) => (
              <tr key={g.key}>
                <td>
                  <span className="font-semibold">{g.code}</span> <span className="text-muted">{g.colour}</span>
                </td>
                <td className="text-muted">{g.category}</td>
                {used.map((s) => (
                  <td key={s} className="num !text-center">
                    {g.sizes[s] || ""}
                  </td>
                ))}
                <td className="num font-semibold">{g.total || "—"}</td>
                {forCloth && <td className="num">{g.cloth}</td>}
                {forCloth && <td className={`num ${g.extra ? "font-semibold text-sky-700" : "text-muted"}`}>{g.extra || "—"}</td>}
                <td className="max-w-[320px] truncate text-muted" title={g.customers}>
                  {g.customers || (forCloth ? "No orders yet — for stock" : "")}
                </td>
                <td className="whitespace-nowrap text-right">
                  {g.total > 0 && (
                    <button type="button" className="link text-xs" onClick={() => onUse([g], false)}>
                      Use
                    </button>
                  )}
                  {g.extra > 0 && (
                    <button type="button" className="link ml-3 text-xs" onClick={() => onUse([g], true)}>
                      Use + {g.extra} extra
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

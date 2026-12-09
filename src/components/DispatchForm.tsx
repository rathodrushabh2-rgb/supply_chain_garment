"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ActionForm, SubmitButton } from "./ActionForm";
import { saveDispatch } from "@/app/actions/dispatch";
import { SIZES } from "@/lib/sizes";
import { fmtDate } from "@/lib/dates";

export type ReadyLine = { id: number; order_id: number; order_no: string; order_date: string; code: string; colour: string | null; category: string; variant_id: number; category_id: number; size: number; ready: number; rate?: number };

export function DispatchForm({
  customers,
  customerId,
  lines,
  billNo,
  today,
  admin,
}: {
  customers: { id: number; name: string; ready: number }[];
  customerId: number | null;
  lines: ReadyLine[];
  billNo: string;
  today: string;
  admin: boolean;
}) {
  const router = useRouter();
  const [vals, setVals] = useState<Record<number, string>>(() => Object.fromEntries(lines.map((l) => [l.id, String(l.ready)])));
  const groups = useMemo(() => {
    const m = new Map<string, { key: string; first: ReadyLine; bySize: Record<number, ReadyLine> }>();
    for (const l of lines) {
      const k = `${l.order_id}:${l.variant_id}:${l.category_id}`;
      let g = m.get(k);
      if (!g) m.set(k, (g = { key: k, first: l, bySize: {} }));
      g.bySize[l.size] = l;
    }
    return [...m.values()];
  }, [lines]);
  const moves = lines.filter((l) => Number(vals[l.id] || 0) > 0).map((l) => ({ id: l.id, q: Number(vals[l.id]) }));
  const pcs = moves.reduce((t, m) => t + m.q, 0);
  const amount = lines.reduce((t, l) => t + Number(vals[l.id] || 0) * (l.rate ?? 0), 0);

  return (
    <ActionForm action={saveDispatch} className="space-y-3">
      <input type="hidden" name="moves" value={JSON.stringify(moves)} />
      <input type="hidden" name="customer_id" value={customerId ?? ""} />
      <div className="card-pad grid gap-3 sm:grid-cols-12">
        <div className="sm:col-span-4">
          <label className="label">Customer *</label>
          <select value={customerId ?? ""} onChange={(e) => router.push(`/dispatch/new?customer=${e.target.value}`)} className="input font-semibold">
            <option value="">— choose a customer with ready pieces —</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.ready} pcs ready)
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="label">Bill no</label>
          <input name="bill_no" defaultValue={billNo} className="input" />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Date</label>
          <input name="dispatch_date" type="date" defaultValue={today} className="input" required />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Transport</label>
          <input name="transport" className="input" />
        </div>
        <div className="sm:col-span-2">
          <label className="label">LR / docket no</label>
          <input name="lr_no" className="input" />
        </div>
        <div className="sm:col-span-12">
          <label className="label">Notes</label>
          <input name="notes" className="input" />
        </div>
      </div>

      {customerId && (
        <>
          <div className="flex items-center gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={() => setVals(Object.fromEntries(lines.map((l) => [l.id, String(l.ready)])))}>
              Send everything ready
            </button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setVals({})}>
              Clear
            </button>
            <span className="ml-auto text-sm text-muted">Small grey number = pieces ready in that size.</span>
          </div>
          <div className="xl-wrap">
            <table className="xl">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Date</th>
                  <th>Design</th>
                  <th>Colour</th>
                  <th>Category</th>
                  {SIZES.map((s) => (
                    <th key={s} className="!text-center" style={{ minWidth: 52 }}>
                      {s}
                    </th>
                  ))}
                  <th className="!text-right">Pcs</th>
                  {admin && <th className="!text-right">Amount</th>}
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => {
                  const rowPcs = Object.values(g.bySize).reduce((t, l) => t + Number(vals[l.id] || 0), 0);
                  const rowAmt = Object.values(g.bySize).reduce((t, l) => t + Number(vals[l.id] || 0) * (l.rate ?? 0), 0);
                  return (
                    <tr key={g.key}>
                      <td className="font-semibold">{g.first.order_no}</td>
                      <td className="text-muted">{fmtDate(g.first.order_date)}</td>
                      <td className="font-semibold">{g.first.code}</td>
                      <td className="text-muted">{g.first.colour}</td>
                      <td className="text-muted">{g.first.category}</td>
                      {SIZES.map((s) => {
                        const l = g.bySize[s];
                        if (!l) return <td key={s} className="bg-[#FCFCFD]" />;
                        return (
                          <td key={s} className="gtd relative">
                            <input
                              value={vals[l.id] ?? ""}
                              inputMode="numeric"
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) => {
                                const n = e.target.value.replace(/\D/g, "");
                                setVals((v) => ({ ...v, [l.id]: n === "" ? "" : String(Math.min(Number(n), l.ready)) }));
                              }}
                              className="gcell text-center font-semibold"
                            />
                            <span className="pointer-events-none absolute right-0.5 top-0 text-[9px] text-muted">{l.ready}</span>
                          </td>
                        );
                      })}
                      <td className="num font-semibold">{rowPcs || ""}</td>
                      {admin && <td className="num">{rowAmt ? "₹" + rowAmt.toLocaleString("en-IN") : ""}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center gap-3">
            <SubmitButton>Save dispatch ({pcs} pcs)</SubmitButton>
            {admin && <span className="text-sm text-muted">Bill value <b className="text-ink">₹{amount.toLocaleString("en-IN")}</b></span>}
          </div>
        </>
      )}
    </ActionForm>
  );
}

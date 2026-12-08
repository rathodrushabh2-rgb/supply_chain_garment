"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { importOrders } from "@/app/actions/import";
import { parseSheet, type ParseResult } from "@/lib/importParse";
import { SIZES } from "@/lib/sizes";

export function ImportOrders({ categories, today }: { categories: { id: number; name: string }[]; today: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<string[]>([]);
  const [sheet, setSheet] = useState("");
  const [parsed, setParsed] = useState<ParseResult | null>(null);
  const [cat, setCat] = useState(String(categories.find((c) => /jacket kurta/i.test(c.name))?.id ?? categories[0]?.id ?? ""));
  const [date, setDate] = useState(today);
  const [skipBilled, setSkipBilled] = useState(true);
  const [useRates, setUseRates] = useState(true);
  const [msg, setMsg] = useState<{ error?: string; ok?: string } | null>(null);
  const [pending, start] = useTransition();

  const load = async (f: File, name?: string) => {
    setMsg(null);
    const { default: readXlsxFile, readSheetNames } = await import("read-excel-file");
    try {
      const names = await readSheetNames(f);
      setSheets(names);
      const use = name ?? names.find((n) => /jacket|kurta|order/i.test(n)) ?? names[0];
      setSheet(use);
      const data = await readXlsxFile(f, { sheet: use });
      setParsed(parseSheet(data as unknown[][]));
    } catch {
      setMsg({ error: "Could not read this file. Save it as .xlsx (File → Download → Microsoft Excel in Google Sheets) and try again." });
    }
  };

  const rows = parsed ? parsed.rows.filter((r) => !(skipBilled && r.billNo)) : [];
  const billed = parsed ? parsed.rows.filter((r) => r.billNo).length : 0;
  const pcs = rows.reduce((t, r) => t + r.total, 0);
  const parties = new Set(rows.map((r) => r.party.toLowerCase())).size;

  return (
    <div className="space-y-4">
      <section className="card-pad space-y-3">
        <h2 className="h2">1. Choose the file</h2>
        <p className="muted">
          In Google Sheets: <b>File → Download → Microsoft Excel (.xlsx)</b>. The sheet should have a row with sizes (34, 36 … 50), a PARTY column, and design numbers like
          2972/4 either as a heading row above each block (like your JACKET KURTA tab) or in a D NO column.
        </p>
        <input
          type="file"
          accept=".xlsx"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              setFile(f);
              load(f);
            }
          }}
          className="block text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-600 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-white"
        />
        {sheets.length > 1 && (
          <label className="flex items-center gap-2 text-sm">
            Sheet / tab:
            <select value={sheet} onChange={(e) => file && load(file, e.target.value)} className="input w-auto">
              {sheets.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        )}
      </section>

      {parsed && (
        <section className="card-pad space-y-3">
          <h2 className="h2">2. Check what was found</h2>
          <p className="text-sm">
            Found <b>{parsed.rows.length}</b> party rows. Columns: {Object.entries(parsed.columns).map(([k, v]) => `${k} → ${v}`).join(" · ") || "—"}
          </p>
          {parsed.warnings.length > 0 && (
            <details className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <summary className="cursor-pointer">{parsed.warnings.length} rows skipped / notes</summary>
              <ul className="mt-1 list-disc pl-5">
                {parsed.warnings.slice(0, 100).map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </details>
          )}
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="label">Category for these orders</label>
              <select value={cat} onChange={(e) => setCat(e.target.value)} className="input">
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Order date (when the sheet has none)</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" />
            </div>
            <label className="flex items-end gap-2 pb-2 text-sm">
              <input type="checkbox" checked={skipBilled} onChange={(e) => setSkipBilled(e.target.checked)} /> Skip rows with a bill no ({billed}) — already dispatched
            </label>
            <label className="flex items-end gap-2 pb-2 text-sm">
              <input type="checkbox" checked={useRates} onChange={(e) => setUseRates(e.target.checked)} /> Use the RATE column
            </label>
          </div>
          <div className="xl-wrap" style={{ maxHeight: 420 }}>
            <table className="xl">
              <thead>
                <tr>
                  <th className="rn">Row</th>
                  <th>Design</th>
                  <th>Colour</th>
                  <th>Party</th>
                  {SIZES.map((s) => (
                    <th key={s} className="!text-center">
                      {s}
                    </th>
                  ))}
                  <th className="!text-right">Total</th>
                  <th className="!text-right">Rate</th>
                  <th>Date</th>
                  <th>Bill no</th>
                </tr>
              </thead>
              <tbody>
                {parsed.rows.slice(0, 500).map((r) => (
                  <tr key={r.sheetRow} className={skipBilled && r.billNo ? "opacity-40" : ""}>
                    <td className="rn">{r.sheetRow}</td>
                    <td className="font-semibold">{r.code}</td>
                    <td>{r.colour}</td>
                    <td>{r.party}</td>
                    {SIZES.map((s) => (
                      <td key={s} className="num !text-center">
                        {r.sizes[s] || ""}
                      </td>
                    ))}
                    <td className="num font-semibold">{r.total}</td>
                    <td className="num">{r.rate ?? ""}</td>
                    <td>{r.date ?? ""}</td>
                    <td>{r.billNo ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {parsed.rows.length > 500 && <p className="text-xs text-muted">Showing the first 500 rows; all {parsed.rows.length} will be imported.</p>}
        </section>
      )}

      {parsed && (
        <section className="card-pad space-y-3">
          <h2 className="h2">3. Import</h2>
          <p className="text-sm">
            Will create pending orders for <b>{parties}</b> parties, <b>{pcs}</b> pcs. New parties, designs and colours are added automatically. Each party gets one order per
            sheet order no / date.
          </p>
          <button
            className="btn-primary"
            disabled={pending || !rows.length}
            onClick={() =>
              start(async () => {
                if (!confirm(`Import ${rows.length} rows (${pcs} pcs) as pending orders?`)) return;
                setMsg(await importOrders({ categoryId: Number(cat), date, rows, useRates }));
              })
            }
          >
            {pending ? "Importing…" : `Import ${rows.length} rows`}
          </button>
          {msg?.error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{msg.error}</p>}
          {msg?.ok && (
            <p className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-800">
              ✓ {msg.ok}{" "}
              <Link href="/orders/by-design" className="link">
                Open the design-wise sheet
              </Link>
            </p>
          )}
        </section>
      )}
      {!parsed && msg?.error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{msg.error}</p>}
    </div>
  );
}

// Reads an order sheet like the "JACKET KURTA" tab:
//  - a header row with sizes (34 36 … 50) and labels (PARTY, D NO, RATE, ORDER DATE, BILL NO …)
//  - design rows ("2972/4" or "2859/1/ BLUE") starting a block, then one row per party with size quantities.
// A flat sheet with a design column on every row also works.

import { SIZES } from "./sizes";

export type ImportRow = {
  sheetRow: number;
  party: string;
  code: string;
  design: number;
  variant: number;
  colour: string | null;
  sizes: Record<number, number>;
  total: number;
  rate: number | null;
  date: string | null;
  orderNo: string | null;
  billNo: string | null;
};

export type ParseResult = { rows: ImportRow[]; warnings: string[]; columns: Record<string, string> };

const CODE_RE = /^\s*(\d{2,6})\s*[\/\-]\s*(\d{1,3})\s*(?:[\/\-\s]+\s*([A-Za-z][A-Za-z .&]*))?\s*$/;

const LABELS: Record<string, string[]> = {
  party: ["party", "all party", "customer", "party name", "name", "client", "buyer"],
  design: ["d no", "dno", "d.no", "design", "design no", "design number", "design no.", "d. no"],
  rate: ["rate", "price", "rate (₹)", "rate ₹"],
  date: ["order date", "date"],
  orderNo: ["order no", "order no.", "ord no"],
  billNo: ["bill no", "bill no.", "bill"],
  colour: ["colour", "color", "shade"],
};

const text = (v: unknown) => (v === null || v === undefined ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim());

function toDate(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = text(v);
  let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/); // dd/mm/yyyy
  if (m) {
    const y = m[3].length === 2 ? "20" + m[3] : m[3];
    return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

const num = (v: unknown) => {
  const n = Number(text(v).replace(/[₹,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

export function parseCodeCell(v: unknown) {
  const m = text(v).match(CODE_RE);
  if (!m) return null;
  return { design: Number(m[1]), variant: Number(m[2]), colour: m[3]?.trim().toUpperCase() || null };
}

export function parseSheet(sheet: unknown[][]): ParseResult {
  const warnings: string[] = [];
  // 1. The size header: the row (in the first 15) with the most size numbers.
  let sizeRow = -1;
  let best = 0;
  for (let r = 0; r < Math.min(sheet.length, 15); r++) {
    const n = (sheet[r] ?? []).filter((c) => SIZES.includes(Number(text(c)) as any)).length;
    if (n > best) {
      best = n;
      sizeRow = r;
    }
  }
  if (sizeRow < 0 || best < 3) return { rows: [], warnings: ["Could not find a row with the sizes (30, 32 … 50) in the first 15 rows."], columns: {} };

  const sizeCol: Record<number, number> = {};
  (sheet[sizeRow] ?? []).forEach((c, i) => {
    const s = Number(text(c));
    if (SIZES.includes(s as any) && sizeCol[s] === undefined) sizeCol[s] = i;
  });

  // 2. Labels can be on the size row or the rows just above/below it. More specific names win ("order date" before "date").
  const col: Record<string, number> = {};
  const labelRows = [sizeRow, sizeRow + 1, sizeRow - 1].filter((r) => r >= 0);
  const sizeCols = new Set(Object.values(sizeCol));
  for (const [k, names] of Object.entries(LABELS)) {
    outer: for (const name of names) {
      for (const r of labelRows) {
        const cells = sheet[r] ?? [];
        for (let i = 0; i < cells.length; i++) {
          if (sizeCols.has(i) && k !== "design") continue;
          if (text(cells[i]).toLowerCase().replace(/\s+/g, " ") === name) {
            col[k] = i;
            break outer;
          }
        }
      }
    }
  }
  // A "D NO" label sitting over the size columns is just a heading, not a column of design numbers.
  if (col.design !== undefined && sizeCols.has(col.design)) delete col.design;
  const isLabelRow = (r: number) => (sheet[r] ?? []).some((c) => Object.values(LABELS).flat().includes(text(c).toLowerCase().replace(/\s+/g, " ")));
  const headerEnd = isLabelRow(sizeRow + 1) ? sizeRow + 1 : sizeRow;
  const columns: Record<string, string> = { sizes: Object.keys(sizeCol).join(", ") };
  const letter = (i: number) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : "") + String.fromCharCode(65 + (i % 26));
  for (const k of Object.keys(LABELS)) if (col[k] !== undefined) columns[k] = `column ${letter(col[k])}`;
  if (col.party === undefined) warnings.push("No PARTY / CUSTOMER column header found — using the first text column on each row.");

  // 3. Data rows.
  const rows: ImportRow[] = [];
  let current: { design: number; variant: number; colour: string | null } | null = null;
  for (let r = headerEnd + 1; r < sheet.length; r++) {
    const row = sheet[r] ?? [];
    const sizes: Record<number, number> = {};
    let total = 0;
    for (const s of SIZES) {
      if (sizeCol[s] === undefined) continue;
      const q = num(row[sizeCol[s]]);
      if (q > 0 && Number.isInteger(q)) {
        sizes[s] = q;
        total += q;
      }
    }
    // Which design does this row belong to?
    let party = col.party !== undefined ? text(row[col.party]) : "";
    const inCol = col.design !== undefined ? parseCodeCell(row[col.design]) : null;
    const anyCode = inCol ?? row.map(parseCodeCell).find(Boolean) ?? null;
    if (anyCode && total === 0) {
      current = anyCode; // a block heading like the green 2972/4 bar
      continue;
    }
    let code = inCol;
    if (!code && anyCode && !party) code = anyCode;
    if (!party && col.party === undefined) party = row.map(text).find((t) => t && !/^\d/.test(t) && !parseCodeCell(t)) ?? "";
    if (total === 0) continue;
    const d = code ?? current;
    if (!d) {
      warnings.push(`Row ${r + 1}: quantities but no design number above it — skipped.`);
      continue;
    }
    if (!party) {
      warnings.push(`Row ${r + 1}: quantities but no party name — skipped.`);
      continue;
    }
    const colour = d.colour ?? (col.colour !== undefined ? text(row[col.colour]).toUpperCase() || null : null);
    rows.push({
      sheetRow: r + 1,
      party: party.replace(/\s+/g, " "),
      code: `${d.design}/${d.variant}`,
      design: d.design,
      variant: d.variant,
      colour,
      sizes,
      total,
      rate: col.rate !== undefined ? num(row[col.rate]) || null : null,
      date: col.date !== undefined ? toDate(row[col.date]) : null,
      orderNo: col.orderNo !== undefined ? text(row[col.orderNo]) || null : null,
      billNo: col.billNo !== undefined ? text(row[col.billNo]) || null : null,
    });
  }
  return { rows, warnings, columns };
}

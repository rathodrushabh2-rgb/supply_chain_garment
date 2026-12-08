"use client";

import { exportXlsx, type Column, type TableRow } from "./DataTable";
import { Icon } from "./Icon";

export function ExportButton({ fileName, columns, rows }: { fileName: string; columns: Column[]; rows: TableRow[] }) {
  return (
    <button type="button" className="btn-secondary" onClick={() => exportXlsx(fileName, columns, rows)} disabled={!rows.length}>
      <Icon name="download" size={15} /> Excel
    </button>
  );
}

import Link from "next/link";
import { DataTable, type Column } from "@/components/DataTable";
import { PageHeader } from "@/components/PageHeader";
import { Tabs } from "@/components/Tabs";
import { daysLeft } from "@/lib/dates";
import { sql } from "@/lib/db";
import { SLIP_TONES, slipState } from "@/lib/status";

export const metadata = { title: "Stitching" };

export default async function StitchPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const show = (await searchParams).show ?? "open";
  const rows = await sql`
    SELECT s.id, s.slip_no, s.issue_date, s.due_date, s.status, s.notes, v.id AS tailor_id, v.name AS tailor, co.order_no AS cloth_no,
           string_agg(DISTINCT vi.code, ', ') AS designs,
           coalesce(sum(st.issued), 0)::int AS issued, coalesce(sum(st.received), 0)::int AS received, coalesce(sum(st.pending), 0)::int AS pending
    FROM stitch_orders s JOIN vendors v ON v.id = s.tailor_id LEFT JOIN cloth_orders co ON co.id = s.cloth_order_id
    LEFT JOIN stitch_status st ON st.stitch_order_id = s.id LEFT JOIN variant_info vi ON vi.id = st.variant_id
    GROUP BY s.id, v.id, co.order_no ORDER BY s.status = 'open' DESC, s.due_date, s.id DESC`;
  const all = rows.map((r) => ({
    ...r,
    state: slipState(r as any),
    days_left: r.status === "open" && r.pending > 0 ? daysLeft(r.due_date) : null,
    href: `/stitch/${r.id}`,
    receive: r.status === "open" && r.pending > 0 ? "Receive pieces" : "",
    rhref: `/stitch/${r.id}/receive`,
    th: `/vendors/${r.tailor_id}`,
  }));
  const isOpen = (s: string) => s === "Overdue" || s === "Due today" || s === "Pending";
  const filtered = all.filter((r) => (show === "open" ? isOpen(r.state) : show === "overdue" ? r.state === "Overdue" : show === "done" ? !isOpen(r.state) : true));
  const cols: Column[] = [
    { key: "slip_no", label: "Slip no", hrefKey: "href", bold: true },
    { key: "tailor", label: "Tailor", hrefKey: "th" },
    { key: "state", label: "Status", type: "badge", tones: SLIP_TONES },
    { key: "receive", label: "Next step", type: "action", hrefKey: "rhref" },
    { key: "issue_date", label: "Given", type: "date" },
    { key: "due_date", label: "Due", type: "date" },
    { key: "days_left", label: "Days left", type: "int" },
    { key: "designs", label: "Designs" },
    { key: "cloth_no", label: "Cloth order" },
    { key: "issued", label: "Given pcs", type: "int", sum: true },
    { key: "received", label: "Received", type: "int", sum: true, blankZero: true },
    { key: "pending", label: "Pending", type: "int", sum: true, blankZero: true, bold: true },

  ];
  const n = (f: (s: string) => boolean) => all.filter((r) => f(r.state)).length;
  return (
    <>
      <PageHeader title="Stitching" sub="Cutting slips given to tailors and what is still pending with them.">
        <Link href="/stitch/new" className="btn-primary">
          + New stitch order
        </Link>
      </PageHeader>
      <Tabs
        active={show}
        tabs={[
          { key: "open", label: "With tailors", href: "/stitch?show=open", count: n(isOpen) },
          { key: "overdue", label: "Overdue", href: "/stitch?show=overdue", count: n((s) => s === "Overdue") },
          { key: "done", label: "Done / closed", href: "/stitch?show=done", count: n((s) => !isOpen(s)) },
          { key: "all", label: "All", href: "/stitch?show=all", count: all.length },
        ]}
      />
      <DataTable columns={cols} rows={filtered} fileName={`stitching-${show}`} />
    </>
  );
}

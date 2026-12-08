import { notFound } from "next/navigation";
import { setVendorActive } from "@/app/actions/masters";
import { ActiveToggle } from "@/components/ActiveToggle";
import { DataTable, type Column } from "@/components/DataTable";
import { PageHeader } from "@/components/PageHeader";
import { KIND_LABEL, VendorForm } from "@/components/VendorForm";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { statusLabel } from "@/lib/queries";
import { today } from "@/lib/dates";

export default async function VendorPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [v] = await sql`SELECT * FROM vendors WHERE id = ${id}`;
  if (!v) notFound();

  let cols: Column[];
  let rows: Record<string, any>[];
  if (v.kind === "tailor") {
    rows = await sql`
      SELECT s.id, s.slip_no, s.issue_date, s.due_date, s.status,
             coalesce(sum(st.issued), 0)::int AS issued, coalesce(sum(st.received), 0)::int AS received, coalesce(sum(st.pending), 0)::int AS pending,
             string_agg(DISTINCT vi.code, ', ') AS designs
      FROM stitch_orders s LEFT JOIN stitch_status st ON st.stitch_order_id = s.id LEFT JOIN variant_info vi ON vi.id = st.variant_id
      WHERE s.tailor_id = ${id} GROUP BY s.id ORDER BY s.issue_date DESC, s.id DESC`;
    rows = rows.map((r) => ({
      ...r,
      href: `/stitch/${r.id}`,
      state: r.status !== "open" ? statusLabel[r.status] : r.pending === 0 ? "Done" : r.due_date < today() ? "Overdue" : "Pending",
    }));
    cols = [
      { key: "slip_no", label: "Slip no", hrefKey: "href", bold: true },
      { key: "issue_date", label: "Given", type: "date" },
      { key: "due_date", label: "Due", type: "date" },
      { key: "designs", label: "Designs" },
      { key: "issued", label: "Given pcs", type: "int", sum: true },
      { key: "received", label: "Received", type: "int", sum: true },
      { key: "pending", label: "Pending", type: "int", sum: true, bold: true, blankZero: true },
      { key: "state", label: "Status", type: "badge", tones: { Overdue: "red", Pending: "amber", Done: "green", Cancelled: "gray", Closed: "gray" } },
    ];
  } else {
    rows = await sql`
      SELECT co.id, co.order_no, co.order_date, co.status, co.job_no, co.design_due, co.fabric,
             cv.name AS cloth_vendor, dv.name AS design_vendor,
             coalesce(sum(cl.meters), 0) AS meters, coalesce(sum(cl.pcs), 0)::int AS pcs,
             string_agg(DISTINCT vi.code, ', ') AS designs
      FROM cloth_orders co
      JOIN vendors cv ON cv.id = co.cloth_vendor_id LEFT JOIN vendors dv ON dv.id = co.design_vendor_id
      LEFT JOIN cloth_order_lines cl ON cl.cloth_order_id = co.id LEFT JOIN variant_info vi ON vi.id = cl.variant_id
      WHERE co.cloth_vendor_id = ${id} OR co.design_vendor_id = ${id}
      GROUP BY co.id, cv.name, dv.name ORDER BY co.order_date DESC, co.id DESC`;
    rows = rows.map((r) => ({ ...r, href: `/cloth/${r.id}`, state: statusLabel[r.status] }));
    cols = [
      { key: "order_no", label: "Order no", hrefKey: "href", bold: true },
      { key: "order_date", label: "Date", type: "date" },
      { key: v.kind === "cloth" ? "design_vendor" : "cloth_vendor", label: v.kind === "cloth" ? "Sent to designer" : "Cloth from" },
      { key: "fabric", label: "Fabric" },
      { key: "designs", label: "Designs" },
      { key: "job_no", label: "Job no" },
      { key: "meters", label: "Metres", type: "int", sum: true },
      { key: "pcs", label: "Planned pcs", type: "int", sum: true },
      { key: "design_due", label: "Design due", type: "date" },
      { key: "state", label: "Status", type: "badge", tones: { "At designer": "violet", "Ready to stitch": "green", "With cloth vendor": "blue", Cancelled: "gray" } },
    ];
  }

  return (
    <>
      <PageHeader title={v.name} sub={KIND_LABEL[v.kind]} back={{ href: `/vendors?kind=${v.kind}`, label: "Vendors" }}>
        {me.role === "admin" && <ActiveToggle active={v.active} action={setVendorActive.bind(null, id)} label="vendor" />}
      </PageHeader>
      <details className="card-pad mb-4">
        <summary className="cursor-pointer text-sm font-semibold text-brand-700">Edit details</summary>
        <div className="mt-3">
          <VendorForm v={v as any} />
        </div>
      </details>
      <h2 className="h2 mb-2">{v.kind === "tailor" ? "Stitch orders" : "Cloth orders"}</h2>
      <DataTable columns={cols} rows={rows} fileName={v.name} />
    </>
  );
}

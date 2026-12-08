import { DataTable, type Column } from "@/components/DataTable";
import { PageHeader } from "@/components/PageHeader";
import { Tabs } from "@/components/Tabs";
import { KIND_LABEL, VendorForm } from "@/components/VendorForm";
import { sql } from "@/lib/db";

export const metadata = { title: "Vendors & tailors" };

export default async function VendorsPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { kind: k } = await searchParams;
  const kind = k === "design" || k === "tailor" ? k : "cloth";
  const rows = await sql`
    SELECT v.id, v.name, v.phone, v.address, v.active,
      (SELECT count(*) FROM cloth_orders co WHERE co.cloth_vendor_id = v.id AND co.status <> 'cancelled')::int AS cloth_orders,
      (SELECT coalesce(sum(cl.meters), 0) FROM cloth_order_lines cl JOIN cloth_orders co ON co.id = cl.cloth_order_id
         WHERE co.cloth_vendor_id = v.id AND co.status <> 'cancelled') AS meters,
      (SELECT count(*) FROM cloth_orders co WHERE co.design_vendor_id = v.id AND co.status = 'at_designer')::int AS at_designer,
      (SELECT count(*) FROM cloth_orders co WHERE co.design_vendor_id = v.id AND co.status = 'at_designer' AND co.design_due < CURRENT_DATE)::int AS designer_late,
      (SELECT coalesce(sum(st.pending), 0) FROM stitch_status st JOIN stitch_orders s ON s.id = st.stitch_order_id WHERE s.tailor_id = v.id)::int AS with_tailor,
      (SELECT count(DISTINCT s.id) FROM stitch_orders s JOIN stitch_status st ON st.stitch_order_id = s.id
         WHERE s.tailor_id = v.id AND s.status = 'open' AND st.pending > 0 AND s.due_date < CURRENT_DATE)::int AS overdue_slips
    FROM vendors v WHERE v.kind = ${kind} ORDER BY v.active DESC, v.name`;
  const [counts] = await sql`SELECT count(*) FILTER (WHERE kind = 'cloth')::int AS cloth, count(*) FILTER (WHERE kind = 'design')::int AS design,
                                    count(*) FILTER (WHERE kind = 'tailor')::int AS tailor FROM vendors`;
  const data = rows.map((r) => ({ ...r, href: `/vendors/${r.id}`, status: r.active ? "" : "Inactive" }));
  const extra: Column[] =
    kind === "cloth"
      ? [
          { key: "cloth_orders", label: "Cloth orders", type: "int", sum: true, blankZero: true },
          { key: "meters", label: "Metres ordered", type: "int", sum: true, blankZero: true },
        ]
      : kind === "design"
        ? [
            { key: "at_designer", label: "Orders at designer", type: "int", sum: true, blankZero: true },
            { key: "designer_late", label: "Late", type: "int", sum: true, blankZero: true },
          ]
        : [
            { key: "with_tailor", label: "Pcs pending", type: "int", sum: true, blankZero: true, bold: true },
            { key: "overdue_slips", label: "Overdue slips", type: "int", sum: true, blankZero: true },
          ];
  const cols: Column[] = [
    { key: "name", label: "Name", hrefKey: "href", width: 200, bold: true },
    { key: "phone", label: "Phone" },
    { key: "address", label: "Address" },
    ...extra,
    { key: "status", label: "", type: "badge" },
  ];
  return (
    <>
      <PageHeader title="Vendors & tailors" sub="Cloth vendors, design (job work) vendors and tailors." />
      <Tabs
        active={kind}
        tabs={[
          { key: "cloth", label: "Cloth vendors", href: "/vendors?kind=cloth", count: counts.cloth },
          { key: "design", label: "Design vendors", href: "/vendors?kind=design", count: counts.design },
          { key: "tailor", label: "Tailors", href: "/vendors?kind=tailor", count: counts.tailor },
        ]}
      />
      <details className="card-pad mb-4">
        <summary className="cursor-pointer text-sm font-semibold text-brand-700">+ Add {KIND_LABEL[kind].toLowerCase()}</summary>
        <div className="mt-3">
          <VendorForm kind={kind} />
        </div>
      </details>
      <DataTable columns={cols} rows={data} fileName={`${kind}-vendors`} />
    </>
  );
}

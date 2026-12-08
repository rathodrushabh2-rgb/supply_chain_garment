import Link from "next/link";
import { DataTable, type Column } from "@/components/DataTable";
import { PageHeader } from "@/components/PageHeader";
import { sql } from "@/lib/db";

export const metadata = { title: "Designs" };

export default async function DesignsPage() {
  const rows = await sql`
    SELECT d.id, d.design_no, d.name, d.fabric, c.name AS category,
           count(v.id)::int AS colours,
           string_agg(v.variant_no || CASE WHEN v.colour IS NULL THEN '' ELSE ' ' || v.colour END, ', ' ORDER BY v.variant_no) AS colour_list,
           coalesce(max(o.pending), 0)::int AS pending, coalesce(max(s.free), 0)::int AS free, coalesce(max(t.at_tailor), 0)::int AS at_tailor,
           d.created_at::date AS created
    FROM designs d
    LEFT JOIN categories c ON c.id = d.category_id
    LEFT JOIN design_variants v ON v.design_id = d.id
    LEFT JOIN (SELECT vi.design_id, sum(ls.pending) AS pending FROM line_status ls JOIN design_variants vi ON vi.id = ls.variant_id GROUP BY 1) o ON o.design_id = d.id
    LEFT JOIN (SELECT vi.design_id, sum(st.free) AS free FROM item_stock st JOIN design_variants vi ON vi.id = st.variant_id GROUP BY 1) s ON s.design_id = d.id
    LEFT JOIN (SELECT vi.design_id, sum(ss.pending) AS at_tailor FROM stitch_status ss JOIN design_variants vi ON vi.id = ss.variant_id GROUP BY 1) t ON t.design_id = d.id
    GROUP BY d.id, c.name ORDER BY d.design_no DESC`;
  const cols: Column[] = [
    { key: "design_no", label: "Design", hrefKey: "href", bold: true, width: 70 },
    { key: "name", label: "Name" },
    { key: "fabric", label: "Fabric" },
    { key: "category", label: "Category" },
    { key: "colours", label: "Colours", type: "int" },
    { key: "colour_list", label: "Colour list" },
    { key: "pending", label: "Pending orders", type: "int", sum: true, blankZero: true, bold: true },
    { key: "at_tailor", label: "At tailor", type: "int", sum: true, blankZero: true },
    { key: "free", label: "Free stock", type: "int", sum: true, blankZero: true },
    { key: "created", label: "Created", type: "date" },
  ];
  return (
    <>
      <PageHeader title="Designs" sub="Every design number with its colours (2972/1, 2972/2 …).">
        <Link href="/designs/new" className="btn-primary">
          + New design
        </Link>
      </PageHeader>
      <DataTable columns={cols} rows={rows.map((r) => ({ ...r, href: `/designs/${r.id}` }))} fileName="designs" />
    </>
  );
}

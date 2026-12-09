import { PageHeader } from "@/components/PageHeader";
import { StitchForm } from "@/components/StitchForm";
import type { GridRow } from "@/components/EntryGrid";
import { today } from "@/lib/dates";
import { nextNo, sql } from "@/lib/db";
import { getCategories, getVariants, getVendors } from "@/lib/refs";
import { stitchNeeds } from "@/lib/queries";
import { clothOptions } from "@/lib/stitchRefs";

export const metadata = { title: "New stitch order" };

export default async function NewStitchPage({ searchParams }: { searchParams: Promise<{ cloth?: string; design?: string }> }) {
  const sp = await searchParams;
  const clothId = Number(sp.cloth) || null;
  const [no, tailors, cloth, variants, categories, needs] = await Promise.all([nextNo("stitch_orders"), getVendors("tailor"), clothOptions(clothId), getVariants(), getCategories(), stitchNeeds(null)]);
  let rows: GridRow[] = [];
  if (clothId) {
    const ls = await sql`SELECT vi.code, c.name AS category FROM cloth_line_status cl JOIN variant_info vi ON vi.id = cl.variant_id
                         JOIN categories c ON c.id = cl.category_id WHERE cl.cloth_order_id = ${clothId} AND cl.to_issue > 0 ORDER BY vi.variant_no`;
    rows = ls.map((l) => ({ code: l.code, category: l.category }));
  } else if (sp.design) {
    const ls = await sql`SELECT vi.code, c.name AS category FROM variant_info vi LEFT JOIN categories c ON c.id = vi.default_category_id
                         WHERE vi.design_id = ${Number(sp.design) || 0} AND vi.active ORDER BY vi.variant_no`;
    rows = ls.map((l) => ({ code: l.code, category: l.category ?? "" }));
  }
  return (
    <>
      <PageHeader title="New stitch order (cutting slip)" sub="Pieces given to a tailor, size by size." back={{ href: "/stitch", label: "Stitching" }} />
      <StitchForm
        slip={{ slip_no: no, issue_date: today(), days: null, cloth_order_id: clothId }}
        initialRows={rows}
        tailors={tailors}
        clothOrders={cloth}
        variants={variants}
        categories={categories}
        needs={needs}
      />
    </>
  );
}

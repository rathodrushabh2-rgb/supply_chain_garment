import { notFound } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { StitchForm } from "@/components/StitchForm";
import { sql } from "@/lib/db";
import { getCategories, getVariants, getVendors } from "@/lib/refs";
import { stitchNeeds } from "@/lib/queries";
import { clothOptions, slipGridRows } from "@/lib/stitchRefs";

export const metadata = { title: "Edit stitch order" };

export default async function EditStitchPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [s] = await sql`SELECT s.*, v.name AS tailor FROM stitch_orders s JOIN vendors v ON v.id = s.tailor_id WHERE s.id = ${id}`;
  if (!s) notFound();
  const [rows, tailors, cloth, variants, categories, needs] = await Promise.all([slipGridRows(id, "issued"), getVendors("tailor"), clothOptions(s.cloth_order_id), getVariants(), getCategories(), stitchNeeds(id)]);
  return (
    <>
      <PageHeader title={`Edit slip ${s.slip_no}`} back={{ href: `/stitch/${id}`, label: "Stitch order" }} />
      <StitchForm slip={s as any} initialRows={rows} tailors={tailors} clothOrders={cloth} variants={variants} categories={categories} needs={needs} />
    </>
  );
}

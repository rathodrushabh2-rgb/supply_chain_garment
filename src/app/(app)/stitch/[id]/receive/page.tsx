import { notFound } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { ReceiveForm } from "@/components/StitchForm";
import { today } from "@/lib/dates";
import { sql } from "@/lib/db";
import { getCategories, getVariants } from "@/lib/refs";
import { slipGridRows } from "@/lib/stitchRefs";

export const metadata = { title: "Receive from tailor" };

export default async function ReceivePage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [s] = await sql`SELECT s.*, v.name AS tailor FROM stitch_orders s JOIN vendors v ON v.id = s.tailor_id WHERE s.id = ${id}`;
  if (!s) notFound();
  const [rows, variants, categories] = await Promise.all([slipGridRows(id, "pending"), getVariants(), getCategories()]);
  return (
    <>
      <PageHeader title={`Receive pieces — slip ${s.slip_no}`} sub={s.tailor} back={{ href: `/stitch/${id}`, label: "Stitch order" }} />
      {rows.length ? (
        <ReceiveForm id={id} initialRows={rows} today={today()} variants={variants} categories={categories} />
      ) : (
        <p className="card-pad text-muted">Nothing is pending on this slip.</p>
      )}
    </>
  );
}

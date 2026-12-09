import Link from "next/link";
import { notFound } from "next/navigation";
import { DataTable, type Column } from "@/components/DataTable";
import { DesignForm } from "@/components/DesignForm";
import { PageHeader } from "@/components/PageHeader";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { pivotSizes, sizeCols, sizeFields } from "@/lib/pivot";
import { itemPipeline } from "@/lib/queries";
import { getCategories } from "@/lib/refs";

export default async function DesignPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const admin = me.role === "admin";
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [[d], variants, rates, categories, pipeline, orderLines] = await Promise.all([
    sql`SELECT * FROM designs WHERE id = ${id}`,
    sql`SELECT id, variant_no, colour, active FROM design_variants WHERE design_id = ${id} ORDER BY variant_no`,
    sql`SELECT category_id, rate FROM design_rates WHERE design_id = ${id}`,
    getCategories(),
    itemPipeline(),
    sql`SELECT ls.*, vi.code, vi.colour, c.name AS category, cu.name AS customer
        FROM line_status ls JOIN variant_info vi ON vi.id = ls.variant_id JOIN categories c ON c.id = ls.category_id
        JOIN customers cu ON cu.id = ls.customer_id
        WHERE vi.design_id = ${id} AND ls.pending > 0 ORDER BY vi.variant_no, ls.order_date`,
  ]);
  if (!d) notFound();

  const pipe = pipeline.filter((p) => p.design_id === id);
  const pipeCols: Column[] = [
    { key: "code", label: "Design", bold: true },
    { key: "colour", label: "Colour" },
    { key: "category", label: "Category" },
    { key: "ordered", label: "Ordered", type: "int", sum: true, blankZero: true },
    { key: "dispatched", label: "Dispatched", type: "int", sum: true, blankZero: true },
    { key: "pending", label: "Pending", type: "int", sum: true, blankZero: true, bold: true },
    { key: "ready", label: "Ready to send", type: "int", sum: true, blankZero: true },
    { key: "free", label: "In stock", type: "int", sum: true, blankZero: true },
    { key: "at_tailor", label: "At tailor", type: "int", sum: true, blankZero: true },
    { key: "ready_to_stitch", label: "Cloth ready", type: "int", sum: true, blankZero: true },
    { key: "in_cloth", label: "Cloth ordered", type: "int", sum: true, blankZero: true },
    { key: "short", label: "Short", type: "int", sum: true, blankZero: true },
  ];

  const pending = pivotSizes(orderLines as any[], "pending", (l: any) => String(l.order_id)).map(({ first, sizes, total }) => ({
    customer: first.customer,
    href: `/orders/${first.order_id}`,
    order_no: first.order_no,
    order_date: first.order_date,
    code: first.code,
    colour: first.colour,
    category: first.category,
    ...sizeFields(sizes),
    total,
  }));
  const pendCols: Column[] = [
    { key: "customer", label: "Customer", bold: true, hrefKey: "href" },
    { key: "order_no", label: "Order" },
    { key: "order_date", label: "Date", type: "date" },
    { key: "code", label: "Design" },
    { key: "colour", label: "Colour" },
    { key: "category", label: "Category" },
    ...sizeCols(),
    { key: "total", label: "Total", type: "int", sum: true, bold: true },
  ];

  return (
    <>
      <PageHeader title={`Design ${d.design_no}`} sub={[d.name, d.fabric].filter(Boolean).join(" · ") || undefined} back={{ href: "/designs", label: "Designs" }}>
        <Link href={`/cloth/new?design=${id}`} className="btn-secondary">
          Order cloth
        </Link>
        <Link href={`/stitch/new?design=${id}`} className="btn-secondary">
          Give for stitching
        </Link>
      </PageHeader>

      <h2 className="h2 mb-2">Where each colour stands</h2>
      <div className="mb-6">
        <DataTable columns={pipeCols} rows={pipe} fileName={`design-${d.design_no}`} searchable={false} maxHeight="none" empty="No orders, cloth or stock for this design yet." />
      </div>

      <h2 className="h2 mb-2">Pending customer orders</h2>
      <div className="mb-6">
        <DataTable columns={pendCols} rows={pending} fileName={`design-${d.design_no}-pending`} maxHeight="none" empty="No pending orders." />
      </div>

      <details className="card-pad" open={!pipe.length}>
        <summary className="cursor-pointer text-sm font-semibold text-brand-700">Edit design, colours{admin ? " and rates" : ""}</summary>
        <div className="mt-4">
          <DesignForm
            d={d as any}
            variants={variants.map((v) => ({ id: v.id, no: v.variant_no, colour: v.colour ?? "" }))}
            categories={categories}
            rates={Object.fromEntries(rates.map((r) => [r.category_id, r.rate]))}
            admin={admin}
          />
        </div>
      </details>
    </>
  );
}

import { notFound } from "next/navigation";
import { ClothForm } from "@/components/ClothForm";
import { PageHeader } from "@/components/PageHeader";
import { sql } from "@/lib/db";
import { clothCover } from "@/lib/queries";
import { getCategories, getVariants, getVendors } from "@/lib/refs";

export const metadata = { title: "Edit cloth order" };

export default async function EditClothPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [[o], lines, clothVendors, designVendors, variants, categories, cover] = await Promise.all([
    sql`SELECT co.*, cv.name AS cloth_vendor, dv.name AS design_vendor FROM cloth_orders co JOIN vendors cv ON cv.id = co.cloth_vendor_id
        LEFT JOIN vendors dv ON dv.id = co.design_vendor_id WHERE co.id = ${id}`,
    sql`SELECT vi.code, c.name AS category, cl.meters, cl.pcs FROM cloth_order_lines cl JOIN variant_info vi ON vi.id = cl.variant_id
        JOIN categories c ON c.id = cl.category_id WHERE cl.cloth_order_id = ${id} ORDER BY cl.id`,
    getVendors("cloth"),
    getVendors("design"),
    getVariants(),
    getCategories(),
    clothCover(),
  ]);
  if (!o) notFound();
  return (
    <>
      <PageHeader title={`Edit cloth order ${o.order_no}`} back={{ href: `/cloth/${id}`, label: "Cloth order" }} />
      <ClothForm
        order={o as any}
        initialRows={lines.map((l) => ({ code: l.code, category: l.category, meters: l.meters ? String(l.meters) : "", pcs: l.pcs ? String(l.pcs) : "" }))}
        clothVendors={clothVendors}
        designVendors={designVendors}
        variants={variants}
        categories={categories}
        cover={cover}
      />
    </>
  );
}

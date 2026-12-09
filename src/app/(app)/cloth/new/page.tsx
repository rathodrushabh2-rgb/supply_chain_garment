import { ClothForm } from "@/components/ClothForm";
import { PageHeader } from "@/components/PageHeader";
import { today } from "@/lib/dates";
import { nextNo, sql } from "@/lib/db";
import { clothCover } from "@/lib/queries";
import { getCategories, getVariants, getVendors } from "@/lib/refs";
import type { GridRow } from "@/components/EntryGrid";

export const metadata = { title: "New cloth order" };

export default async function NewClothPage({ searchParams }: { searchParams: Promise<{ design?: string }> }) {
  const { design } = await searchParams;
  const [no, clothVendors, designVendors, variants, categories, cover] = await Promise.all([
    nextNo("cloth_orders"),
    getVendors("cloth"),
    getVendors("design"),
    getVariants(),
    getCategories(),
    clothCover(),
  ]);
  let rows: GridRow[] = [];
  let fabric: string | null = null;
  if (design) {
    const vs = await sql`SELECT vi.code, vi.fabric, c.name AS category FROM variant_info vi LEFT JOIN categories c ON c.id = vi.default_category_id
                         WHERE vi.design_id = ${Number(design) || 0} AND vi.active ORDER BY vi.variant_no`;
    rows = vs.map((v) => ({ code: v.code, category: v.category ?? "" }));
    fabric = vs[0]?.fabric ?? null;
  }
  return (
    <>
      <PageHeader title="New cloth order" sub="Cloth ordered from a vendor, sent straight to the design vendor. Enter metres and how many pieces it will make." back={{ href: "/cloth", label: "Cloth & design" }} />
      <ClothForm order={{ order_no: no, order_date: today(), fabric }} initialRows={rows} clothVendors={clothVendors} designVendors={designVendors} variants={variants} categories={categories} cover={cover} />
    </>
  );
}

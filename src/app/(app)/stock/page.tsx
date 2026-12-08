import Link from "next/link";
import { DataTable, type Column } from "@/components/DataTable";
import { PageHeader } from "@/components/PageHeader";
import { Tabs } from "@/components/Tabs";
import { sql } from "@/lib/db";
import { pivotSizes, sizeCols, sizeFields } from "@/lib/pivot";

export const metadata = { title: "Stock" };

const VIEWS = {
  free: { label: "Free stock", key: "free", help: "Finished pieces not reserved for any order." },
  reserved: { label: "Reserved (dispatch pending)", key: "reserved", help: "Pieces set aside for customers, waiting to be dispatched." },
  in_hand: { label: "All in hand", key: "in_hand", help: "Everything physically in the godown: free + reserved." },
} as const;

export default async function StockPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const v = (await searchParams).view;
  const view = v === "reserved" || v === "in_hand" ? v : "free";
  const lines = await sql`
    SELECT s.variant_id, s.category_id, s.size, s.free, s.in_hand, s.allocated - s.dispatched AS reserved, vi.code, vi.colour, vi.design_id, c.name AS category
    FROM item_stock s JOIN variant_info vi ON vi.id = s.variant_id JOIN categories c ON c.id = s.category_id
    ORDER BY vi.design_no DESC, vi.variant_no, c.sort`;
  const key = VIEWS[view].key;
  const rows = pivotSizes(lines.filter((l) => l[key] !== 0) as any[], key).map((p) => ({
    code: p.first.code,
    href: `/designs/${p.first.design_id}`,
    colour: p.first.colour,
    category: p.first.category,
    ...sizeFields(p.sizes),
    total: p.total,
  }));
  const tot = (k: string) => lines.reduce((t, l) => t + l[k], 0);
  const cols: Column[] = [
    { key: "code", label: "Design", hrefKey: "href", bold: true, sticky: true, width: 80 },
    { key: "colour", label: "Colour" },
    { key: "category", label: "Category" },
    ...sizeCols(),
    { key: "total", label: "Total", type: "int", sum: true, bold: true },
  ];
  return (
    <>
      <PageHeader title="Stock" sub={VIEWS[view].help}>
        <Link href="/stock/adjust" className="btn-secondary">
          Opening stock / adjust
        </Link>
        <Link href="/allocate" className="btn-primary">
          Reserve for orders
        </Link>
      </PageHeader>
      <Tabs
        active={view}
        tabs={[
          { key: "free", label: "Free stock", href: "/stock?view=free", count: tot("free") },
          { key: "reserved", label: "Reserved (dispatch pending)", href: "/stock?view=reserved", count: tot("reserved") },
          { key: "in_hand", label: "All in hand", href: "/stock?view=in_hand", count: tot("in_hand") },
        ]}
      />
      <DataTable columns={cols} rows={rows} fileName={`stock-${view}`} empty="No pieces." />
    </>
  );
}

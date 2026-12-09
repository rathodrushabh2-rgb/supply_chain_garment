import Link from "next/link";
import { AllocateTable, type AllocRow } from "@/components/AllocateTable";
import { PageHeader } from "@/components/PageHeader";
import { Tabs } from "@/components/Tabs";
import { sql } from "@/lib/db";

export const metadata = { title: "Change who gets stock" };

export default async function AllocatePage({ searchParams }: { searchParams: Promise<{ tab?: string; order?: string; stitch?: string; customer?: string; received?: string }> }) {
  const sp = await searchParams;
  const tab = sp.tab === "release" ? "release" : "reserve";
  const order = Number(sp.order) || null;
  const stitch = Number(sp.stitch) || null;
  const customer = Number(sp.customer) || null;

  const rows = await sql`
    SELECT ls.id, ls.variant_id || ':' || ls.category_id || ':' || ls.size AS item, vi.code, vi.colour, c.name AS category, ls.size,
           cu.name AS customer, ls.order_no, ls.order_date,
           CASE WHEN ${tab} = 'reserve' THEN ls.qty - ls.allocated ELSE ls.ready END AS need,
           coalesce(s.free, 0) AS free
    FROM line_status ls
    JOIN variant_info vi ON vi.id = ls.variant_id JOIN categories c ON c.id = ls.category_id JOIN customers cu ON cu.id = ls.customer_id
    LEFT JOIN item_stock s ON s.variant_id = ls.variant_id AND s.category_id = ls.category_id AND s.size = ls.size
    WHERE ls.order_status = 'open'
      AND (CASE WHEN ${tab} = 'reserve' THEN ls.qty > ls.allocated AND coalesce(s.free, 0) > 0 ELSE ls.ready > 0 END)
      AND (${order}::int IS NULL OR ls.order_id = ${order}::int)
      AND (${customer}::int IS NULL OR ls.customer_id = ${customer}::int)
      AND (${stitch}::int IS NULL OR EXISTS (SELECT 1 FROM stitch_lines sl WHERE sl.stitch_order_id = ${stitch}::int
             AND sl.variant_id = ls.variant_id AND sl.category_id = ls.category_id AND sl.size = ls.size))
    ORDER BY vi.design_no, vi.variant_no, c.sort, ls.size, ls.order_date, ls.order_id`;

  const [free] = await sql`
    SELECT coalesce(sum(s.free), 0)::int AS free,
           coalesce(sum(s.free) FILTER (WHERE NOT EXISTS (
             SELECT 1 FROM line_status ls WHERE ls.order_status = 'open' AND ls.qty > ls.allocated
               AND ls.variant_id = s.variant_id AND ls.category_id = s.category_id AND ls.size = s.size)), 0)::int AS unwanted
    FROM item_stock s WHERE s.free > 0`;

  const filter = order ? `order` : stitch ? "stitch slip" : customer ? "customer" : null;
  const qs = (t: string) => `/allocate?tab=${t}${order ? `&order=${order}` : ""}${stitch ? `&stitch=${stitch}` : ""}${customer ? `&customer=${customer}` : ""}`;

  return (
    <>
      <PageHeader
        title="Change who gets stock"
        sub="Pieces go to waiting orders automatically, oldest first. Use this only to change that."
      >
        <Link href="/stock" className="btn-secondary">
          Stock
        </Link>
        <Link href="/dispatch/new" className="btn-primary">
          Dispatch
        </Link>
      </PageHeader>
      <Tabs
        active={tab}
        tabs={[
          { key: "reserve", label: "Give stock to an order", href: qs("reserve") },
          { key: "release", label: "Take back from a customer", href: qs("release") },
        ]}
      />
      {filter && (
        <p className="mb-3 text-sm text-muted">
          Showing only this {filter}.{" "}
          <Link href={`/allocate?tab=${tab}`} className="link">
            Show everything
          </Link>
        </p>
      )}
      {rows.length ? (
        <AllocateTable key={tab + rows.length} rows={rows as AllocRow[]} mode={tab} />
      ) : (
        <div className="card-pad text-sm text-muted">
          {tab === "reserve" ? "No stock matches a waiting order right now." : "Nothing is ready to send right now."}
        </div>
      )}
      {tab === "reserve" && free.unwanted > 0 && (
        <p className="mt-4 text-sm text-muted">
          {free.unwanted} pcs in stock have no waiting order — they stay in{" "}
          <Link href="/stock" className="link">
            stock
          </Link>
          .
        </p>
      )}
    </>
  );
}

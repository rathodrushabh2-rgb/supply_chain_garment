import Link from "next/link";
import { DataTable, type Column } from "@/components/DataTable";
import { PageHeader } from "@/components/PageHeader";
import { Tabs } from "@/components/Tabs";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { ORDER_TONES, orderState } from "@/lib/orderRows";

export const metadata = { title: "Customer orders" };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const me = await requireUser();
  const admin = me.role === "admin";
  const show = (await searchParams).show ?? "pending";
  const rows = await sql`
    SELECT o.id, o.order_no, o.order_date, o.status, o.notes, c.id AS customer_id, c.name AS customer, c.city,
           count(DISTINCT ls.variant_id)::int AS designs,
           string_agg(DISTINCT vi.code, ', ') AS codes,
           sum(ls.qty)::int AS qty, sum(ls.dispatched)::int AS dispatched, sum(ls.pending)::int AS pending, sum(ls.ready)::int AS ready,
           sum(ls.qty * ls.rate) AS value
    FROM customer_orders o JOIN customers c ON c.id = o.customer_id
    LEFT JOIN line_status ls ON ls.order_id = o.id LEFT JOIN variant_info vi ON vi.id = ls.variant_id
    GROUP BY o.id, c.id ORDER BY o.order_date DESC, o.id DESC`;
  const all = rows.map((r) => ({ ...r, state: orderState(r as any), href: `/orders/${r.id}`, chref: `/customers/${r.customer_id}` }));
  const filtered = all.filter((r) =>
    show === "pending" ? r.state !== "Completed" && r.state !== "Cancelled" : show === "done" ? r.state === "Completed" : show === "cancelled" ? r.state === "Cancelled" : true,
  );
  const cols: Column[] = [
    { key: "order_no", label: "Order", hrefKey: "href", bold: true },
    { key: "order_date", label: "Date", type: "date" },
    { key: "customer", label: "Customer", hrefKey: "chref", width: 160 },
    { key: "city", label: "City" },
    { key: "codes", label: "Designs" },
    { key: "qty", label: "Ordered", type: "int", sum: true },
    { key: "dispatched", label: "Dispatched", type: "int", sum: true, blankZero: true },
    { key: "pending", label: "Pending", type: "int", sum: true, blankZero: true, bold: true },
    { key: "ready", label: "Ready to send", type: "int", sum: true, blankZero: true },
    ...(admin ? ([{ key: "value", label: "Order value", type: "money", sum: true }] as Column[]) : []),
    { key: "state", label: "Status", type: "badge", tones: ORDER_TONES },
    { key: "notes", label: "Notes" },
  ];
  const count = (f: (s: string) => boolean) => all.filter((r) => f(r.state)).length;
  return (
    <>
      <PageHeader title="Customer orders">
        <Link href="/orders/by-design" className="btn-secondary">
          Design-wise sheet
        </Link>
        <Link href="/orders/new" className="btn-primary">
          + New order
        </Link>
      </PageHeader>
      <Tabs
        active={show}
        tabs={[
          { key: "pending", label: "Pending", href: "/orders?show=pending", count: count((s) => s !== "Completed" && s !== "Cancelled") },
          { key: "done", label: "Completed", href: "/orders?show=done", count: count((s) => s === "Completed") },
          { key: "cancelled", label: "Cancelled", href: "/orders?show=cancelled", count: count((s) => s === "Cancelled") },
          { key: "all", label: "All", href: "/orders?show=all", count: all.length },
        ]}
      />
      <DataTable columns={cols} rows={filtered} fileName={`orders-${show}`} />
    </>
  );
}

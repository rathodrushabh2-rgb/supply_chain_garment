import Link from "next/link";
import { DataTable, type Column } from "@/components/DataTable";
import { PageHeader } from "@/components/PageHeader";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";

export const metadata = { title: "Dispatches" };

export default async function DispatchPage() {
  const me = await requireUser();
  const admin = me.role === "admin";
  const [ready, rows] = await Promise.all([
    sql`SELECT c.id, c.name, c.city, sum(ls.ready)::int AS ready, count(DISTINCT ls.order_id)::int AS orders, sum(ls.ready * ls.rate) AS value
        FROM line_status ls JOIN customers c ON c.id = ls.customer_id WHERE ls.ready > 0 GROUP BY c.id ORDER BY sum(ls.ready) DESC`,
    sql`SELECT d.id, d.bill_no, d.dispatch_date, d.transport, d.lr_no, d.total, c.id AS customer_id, c.name AS customer, c.city,
               coalesce(sum(dl.qty), 0)::int AS pcs, u.name AS by_name
        FROM dispatches d JOIN customers c ON c.id = d.customer_id LEFT JOIN dispatch_lines dl ON dl.dispatch_id = d.id LEFT JOIN users u ON u.id = d.created_by
        GROUP BY d.id, c.id, u.name ORDER BY d.dispatch_date DESC, d.id DESC`,
  ]);
  const readyCols: Column[] = [
    { key: "name", label: "Customer", hrefKey: "href", bold: true, width: 200 },
    { key: "city", label: "City" },
    { key: "orders", label: "Orders", type: "int" },
    { key: "ready", label: "Pcs ready to send", type: "int", sum: true, bold: true },
    ...(admin ? ([{ key: "value", label: "Value", type: "money", sum: true }] as Column[]) : []),
    { key: "action", label: "", hrefKey: "href" },
  ];
  const cols: Column[] = [
    { key: "bill_no", label: "Bill no", hrefKey: "href", bold: true },
    { key: "dispatch_date", label: "Date", type: "date" },
    { key: "customer", label: "Customer", hrefKey: "chref", width: 180 },
    { key: "city", label: "City" },
    { key: "pcs", label: "Pcs", type: "int", sum: true },
    ...(admin ? ([{ key: "total", label: "Amount", type: "money", sum: true }] as Column[]) : []),
    { key: "transport", label: "Transport" },
    { key: "lr_no", label: "LR no" },
    { key: "by_name", label: "By" },
  ];
  return (
    <>
      <PageHeader title="Dispatches" sub="Pieces ready to send, and everything already sent.">
        <Link href="/dispatch/new" className="btn-primary">
          + New dispatch
        </Link>
      </PageHeader>
      <h2 className="h2 mb-2">Ready to send</h2>
      <div className="mb-6">
        <DataTable
          columns={readyCols}
          rows={ready.map((r) => ({ ...r, href: `/dispatch/new?customer=${r.id}`, action: "Dispatch →" }))}
          fileName="dispatch-pending"
          searchable={false}
          maxHeight="40vh"
          empty="Nothing is ready to send. Pieces become ready when they come back from the tailor."
        />
      </div>
      <h2 className="h2 mb-2">Dispatched</h2>
      <DataTable columns={cols} rows={rows.map((r) => ({ ...r, href: `/dispatch/${r.id}`, chref: `/customers/${r.customer_id}` }))} fileName="dispatches" />
    </>
  );
}

import { DataTable, type Column } from "@/components/DataTable";
import { PageHeader, Stat } from "@/components/PageHeader";
import { PaymentForm } from "@/components/PaymentForm";
import { requireAdmin } from "@/lib/auth";
import { today } from "@/lib/dates";
import { sql } from "@/lib/db";
import { money } from "@/lib/format";
import { getCustomers } from "@/lib/refs";

export const metadata = { title: "Payments" };

export default async function PaymentsPage() {
  await requireAdmin();
  const [customers, rows, [t]] = await Promise.all([
    getCustomers(),
    sql`SELECT p.*, c.name AS customer, u.name AS by_name FROM payments p JOIN customers c ON c.id = p.customer_id LEFT JOIN users u ON u.id = p.created_by
        ORDER BY p.pay_date DESC, p.id DESC LIMIT 2000`,
    sql`SELECT (SELECT coalesce(sum(total), 0) FROM dispatches) AS billed, (SELECT coalesce(sum(amount), 0) FROM payments) AS paid,
               (SELECT coalesce(sum(amount), 0) FROM payments WHERE date_trunc('month', pay_date) = date_trunc('month', CURRENT_DATE)) AS month`,
  ]);
  const cols: Column[] = [
    { key: "pay_date", label: "Date", type: "date" },
    { key: "customer", label: "Customer", hrefKey: "href", bold: true, width: 200 },
    { key: "amount", label: "Amount", type: "money", sum: true, bold: true },
    { key: "mode", label: "Mode" },
    { key: "ref", label: "Ref" },
    { key: "note", label: "Note" },
    { key: "by_name", label: "By" },
  ];
  return (
    <>
      <PageHeader title="Payments" sub="Money received from customers." />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label="Total billed" value={money(t.billed)} />
        <Stat label="Total received" value={money(t.paid)} tone="green" />
        <Stat label="Outstanding" value={money(t.billed - t.paid)} tone={t.billed - t.paid > 0 ? "red" : "default"} href="/reports?r=customers" />
        <Stat label="Received this month" value={money(t.month)} />
      </div>
      <section className="card-pad mb-5">
        <h2 className="h2 mb-3">Record a payment</h2>
        <PaymentForm customers={customers} today={today()} />
      </section>
      <DataTable columns={cols} rows={rows.map((r) => ({ ...r, href: `/customers/${r.customer_id}` }))} fileName="payments" />
    </>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { deletePayment } from "@/app/actions/dispatch";
import { setCustomerActive } from "@/app/actions/masters";
import { ActiveToggle } from "@/components/ActiveToggle";
import { ConfirmButton } from "@/components/ConfirmButton";
import { CustomerForm } from "@/components/CustomerForm";
import { DataTable, type Column } from "@/components/DataTable";
import { PageHeader, Stat } from "@/components/PageHeader";
import { PaymentForm } from "@/components/PaymentForm";
import { Tabs } from "@/components/Tabs";
import { requireUser } from "@/lib/auth";
import { fmtDate, today } from "@/lib/dates";
import { sql } from "@/lib/db";
import { money } from "@/lib/format";
import { ORDER_TONES, orderState } from "@/lib/orderRows";
import { customerSummary } from "@/lib/queries";

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const me = await requireUser();
  const admin = me.role === "admin";
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const tab = (await searchParams).tab ?? "design";
  const [[c], [s]] = await Promise.all([sql`SELECT * FROM customers WHERE id = ${id}`, customerSummary(id)]);
  if (!c) notFound();

  let body: React.ReactNode = null;
  if (tab === "design") {
    const rows = await sql`
      SELECT vi.code, vi.colour, cat.name AS category,
             sum(CASE WHEN ls.order_status = 'open' THEN ls.qty ELSE ls.dispatched END)::int AS ordered,
             sum(ls.dispatched)::int AS dispatched, sum(ls.ready)::int AS ready, sum(ls.pending)::int AS pending,
             sum(ls.dispatched * ls.rate) AS dispatched_value, sum(ls.pending * ls.rate) AS pending_value,
             max(ls.rate) AS rate
      FROM line_status ls JOIN variant_info vi ON vi.id = ls.variant_id JOIN categories cat ON cat.id = ls.category_id
      WHERE ls.customer_id = ${id} GROUP BY vi.code, vi.colour, vi.design_no, vi.variant_no, cat.name, cat.sort
      ORDER BY vi.design_no DESC, vi.variant_no, cat.sort`;
    const cols: Column[] = [
      { key: "code", label: "Design", bold: true },
      { key: "colour", label: "Colour" },
      { key: "category", label: "Category" },
      { key: "ordered", label: "Ordered", type: "int", sum: true },
      { key: "dispatched", label: "Dispatched", type: "int", sum: true, blankZero: true },
      { key: "ready", label: "Ready to send", type: "int", sum: true, blankZero: true },
      { key: "pending", label: "Pending", type: "int", sum: true, blankZero: true, bold: true },
      ...(admin
        ? ([
            { key: "rate", label: "Rate", type: "money" },
            { key: "dispatched_value", label: "Dispatched ₹", type: "money", sum: true, blankZero: true },
            { key: "pending_value", label: "Pending ₹", type: "money", sum: true, blankZero: true },
          ] as Column[])
        : []),
    ];
    body = <DataTable columns={cols} rows={rows} fileName={`${c.name}-by-design`} />;
  } else if (tab === "orders") {
    const rows = await sql`
      SELECT o.id, o.order_no, o.order_date, o.status, o.notes, string_agg(DISTINCT vi.code, ', ') AS codes,
             sum(ls.qty)::int AS qty, sum(ls.dispatched)::int AS dispatched, sum(ls.pending)::int AS pending, sum(ls.ready)::int AS ready, sum(ls.qty * ls.rate) AS value
      FROM customer_orders o LEFT JOIN line_status ls ON ls.order_id = o.id LEFT JOIN variant_info vi ON vi.id = ls.variant_id
      WHERE o.customer_id = ${id} GROUP BY o.id ORDER BY o.order_date DESC, o.id DESC`;
    body = (
      <DataTable
        columns={[
          { key: "order_no", label: "Order", hrefKey: "href", bold: true },
          { key: "order_date", label: "Date", type: "date" },
          { key: "codes", label: "Designs" },
          { key: "qty", label: "Ordered", type: "int", sum: true },
          { key: "dispatched", label: "Dispatched", type: "int", sum: true, blankZero: true },
          { key: "pending", label: "Pending", type: "int", sum: true, blankZero: true, bold: true },
          ...(admin ? ([{ key: "value", label: "Value", type: "money", sum: true }] as Column[]) : []),
          { key: "state", label: "Status", type: "badge", tones: ORDER_TONES },
          { key: "notes", label: "Notes" },
        ]}
        rows={rows.map((r) => ({ ...r, href: `/orders/${r.id}`, state: orderState(r as any) }))}
        fileName={`${c.name}-orders`}
      />
    );
  } else if (tab === "dispatches") {
    const rows = await sql`SELECT d.id, d.bill_no, d.dispatch_date, d.total, d.transport, d.lr_no, coalesce(sum(dl.qty), 0)::int AS pcs
                           FROM dispatches d LEFT JOIN dispatch_lines dl ON dl.dispatch_id = d.id WHERE d.customer_id = ${id}
                           GROUP BY d.id ORDER BY d.dispatch_date DESC, d.id DESC`;
    body = (
      <DataTable
        columns={[
          { key: "bill_no", label: "Bill no", hrefKey: "href", bold: true },
          { key: "dispatch_date", label: "Date", type: "date" },
          { key: "pcs", label: "Pcs", type: "int", sum: true },
          ...(admin ? ([{ key: "total", label: "Amount", type: "money", sum: true }] as Column[]) : []),
          { key: "transport", label: "Transport" },
          { key: "lr_no", label: "LR no" },
        ]}
        rows={rows.map((r) => ({ ...r, href: `/dispatch/${r.id}` }))}
        fileName={`${c.name}-dispatches`}
      />
    );
  } else if (tab === "statement" && admin) {
    const rows = await sql`
      SELECT * FROM (
        SELECT d.dispatch_date AS date, 'Bill ' || d.bill_no AS particulars, d.total AS debit, 0 AS credit, d.id AS ref_id, 'd' AS kind, d.created_at
        FROM dispatches d WHERE d.customer_id = ${id}
        UNION ALL
        SELECT p.pay_date, 'Payment' || coalesce(' · ' || p.mode, '') || coalesce(' · ' || p.ref, '') || coalesce(' · ' || p.note, ''), 0, p.amount, p.id, 'p', p.created_at
        FROM payments p WHERE p.customer_id = ${id}
      ) x ORDER BY date, created_at`;
    let bal = 0;
    const withBal = rows.map((r) => ({ ...r, balance: (bal += r.debit - r.credit), href: r.kind === "d" ? `/dispatch/${r.ref_id}` : undefined }));
    const payments = rows.filter((r) => r.kind === "p").reverse();
    body = (
      <div className="space-y-5">
        <section className="card-pad">
          <h2 className="h2 mb-3">Record a payment</h2>
          <PaymentForm customerId={id} today={today()} />
        </section>
        <DataTable
          columns={[
            { key: "date", label: "Date", type: "date" },
            { key: "particulars", label: "Particulars", hrefKey: "href", width: 260 },
            { key: "debit", label: "Billed", type: "money", sum: true, blankZero: true },
            { key: "credit", label: "Received", type: "money", sum: true, blankZero: true },
            { key: "balance", label: "Balance", type: "money", bold: true },
          ]}
          rows={withBal}
          fileName={`${c.name}-statement`}
          searchable={false}
        />
        {payments.length > 0 && (
          <details className="card-pad">
            <summary className="cursor-pointer text-sm font-semibold text-muted">Delete a wrong payment entry</summary>
            <div className="mt-2 divide-y divide-line">
              {payments.map((p) => (
                <div key={p.ref_id} className="flex items-center gap-3 py-1.5 text-sm">
                  <span className="w-24">{fmtDate(p.date)}</span>
                  <b className="w-28 tabular-nums">{money(p.credit)}</b>
                  <span className="flex-1 text-muted">{p.particulars}</span>
                  <ConfirmButton action={deletePayment.bind(null, p.ref_id)} confirm="Delete this payment?" className="btn-ghost btn-sm text-red-600">
                    Delete
                  </ConfirmButton>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    );
  }

  return (
    <>
      <PageHeader title={c.name} sub={[c.city, c.phone, c.gstin && `GSTIN ${c.gstin}`].filter(Boolean).join(" · ") || undefined} back={{ href: "/customers", label: "Customers" }}>
        <Link href={`/orders/new?customer=${id}`} className="btn-primary">
          + New order
        </Link>
        {s.ready > 0 && (
          <Link href={`/dispatch/new?customer=${id}`} className="btn-secondary">
            Dispatch {s.ready} pcs
          </Link>
        )}
        {admin && <ActiveToggle active={c.active} action={setCustomerActive.bind(null, id)} />}
      </PageHeader>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Stat label="Ordered" value={s.ordered} />
        <Stat label="Dispatched" value={s.dispatched} />
        <Stat label="Ready to send" value={s.ready} tone="blue" />
        <Stat label="Pending" value={s.pending} tone="amber" />
        {admin && <Stat label="Billed" value={money(s.billed)} />}
        {admin && <Stat label="Paid" value={money(s.paid)} tone="green" />}
        {admin && <Stat label="Balance" value={money(s.balance)} tone={s.balance > 0 ? "red" : "default"} sub={s.last_dispatch ? `Last bill ${fmtDate(s.last_dispatch)}` : undefined} />}
      </div>
      <Tabs
        active={tab}
        tabs={[
          { key: "design", label: "By design", href: `/customers/${id}?tab=design` },
          { key: "orders", label: "Orders", href: `/customers/${id}?tab=orders` },
          { key: "dispatches", label: "Dispatches", href: `/customers/${id}?tab=dispatches` },
          ...(admin ? [{ key: "statement", label: "Payments & statement", href: `/customers/${id}?tab=statement` }] : []),
          { key: "details", label: "Details", href: `/customers/${id}?tab=details` },
        ]}
      />
      {tab === "details" ? (
        <section className="card-pad">
          <CustomerForm c={c as any} />
        </section>
      ) : (
        body
      )}
    </>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelOrder, reopenOrder } from "@/app/actions/orders";
import { ConfirmButton, PrintButton } from "@/components/ConfirmButton";
import { DataTable, TONES, type Column } from "@/components/DataTable";
import { PageHeader } from "@/components/PageHeader";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/dates";
import { sql } from "@/lib/db";
import { money } from "@/lib/format";
import { ORDER_TONES, orderState } from "@/lib/orderRows";
import { pivotSizes, sizeCols, sizeFields } from "@/lib/pivot";

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const admin = me.role === "admin";
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [[o], lines, dispatches] = await Promise.all([
    sql`SELECT o.*, c.name AS customer, c.city, c.phone, u.name AS created_by_name
        FROM customer_orders o JOIN customers c ON c.id = o.customer_id LEFT JOIN users u ON u.id = o.created_by WHERE o.id = ${id}`,
    sql`SELECT ls.*, vi.code, vi.colour, c.name AS category, c.sort
        FROM line_status ls JOIN variant_info vi ON vi.id = ls.variant_id JOIN categories c ON c.id = ls.category_id
        WHERE ls.order_id = ${id} ORDER BY vi.design_no, vi.variant_no, c.sort, ls.size`,
    sql`SELECT d.id, d.bill_no, d.dispatch_date, sum(dl.qty)::int AS qty, sum(dl.amount) AS amount
        FROM dispatches d JOIN dispatch_lines dl ON dl.dispatch_id = d.id JOIN order_lines ol ON ol.id = dl.order_line_id
        WHERE ol.order_id = ${id} GROUP BY d.id ORDER BY d.dispatch_date`,
  ]);
  if (!o) notFound();

  const sum = (k: string) => lines.reduce((t, l) => t + Number(l[k]), 0);
  const tot = { qty: sum("qty"), dispatched: sum("dispatched"), pending: sum("pending"), ready: sum("ready") };
  const state = orderState({ status: o.status, ...tot });
  const value = lines.reduce((t, l) => t + l.qty * l.rate, 0);

  const base = (p: ReturnType<typeof pivotSizes<any>>[number]) => ({ code: p.first.code, colour: p.first.colour, category: p.first.category });
  const ordered = pivotSizes(lines as any[]).map((p) => {
    const ln = lines.filter((l) => l.variant_id === p.first.variant_id && l.category_id === p.first.category_id);
    const s = (k: string) => ln.reduce((t, l) => t + Number(l[k]), 0);
    return { ...base(p), ...sizeFields(p.sizes), total: p.total, dispatched: s("dispatched"), ready: s("ready"), pending: s("pending"), rate: p.first.rate, amount: p.total * p.first.rate };
  });
  const pending = pivotSizes(lines.filter((l) => l.pending > 0) as any[], "pending").map((p) => ({ ...base(p), ...sizeFields(p.sizes), total: p.total }));
  const ready = pivotSizes(lines.filter((l) => l.ready > 0) as any[], "ready").map((p) => ({ ...base(p), ...sizeFields(p.sizes), total: p.total }));

  const head: Column[] = [
    { key: "code", label: "Design", bold: true },
    { key: "colour", label: "Colour" },
    { key: "category", label: "Category" },
  ];
  const orderCols: Column[] = [
    ...head,
    ...sizeCols(),
    { key: "total", label: "Total", type: "int", sum: true, bold: true },
    { key: "dispatched", label: "Sent", type: "int", sum: true, blankZero: true },
    { key: "ready", label: "Ready", type: "int", sum: true, blankZero: true },
    { key: "pending", label: "Pending", type: "int", sum: true, blankZero: true, bold: true },
    ...(admin
      ? ([
          { key: "rate", label: "Rate", type: "money" },
          { key: "amount", label: "Amount", type: "money", sum: true },
        ] as Column[])
      : []),
  ];
  const sizeOnly: Column[] = [...head, ...sizeCols(), { key: "total", label: "Total", type: "int", sum: true, bold: true }];

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            Order {o.order_no} <span className={`badge ${TONES[ORDER_TONES[state as keyof typeof ORDER_TONES]]}`}>{state}</span>
          </span>
        }
        sub={
          <>
            <Link href={`/customers/${o.customer_id}`} className="link">
              {o.customer}
            </Link>
            {o.city ? ` · ${o.city}` : ""} · {fmtDate(o.order_date)}
            {o.created_by_name ? ` · entered by ${o.created_by_name}` : ""}
          </>
        }
        back={{ href: "/orders", label: "Orders" }}
      >
        {o.status === "open" && (
          <>
            <Link href={`/orders/${id}/edit`} className="btn-secondary">
              Edit
            </Link>
            {tot.pending - tot.ready > 0 && (
              <Link href={`/allocate?order=${id}`} className="btn-secondary">
                Reserve from stock
              </Link>
            )}
            {tot.ready > 0 && (
              <Link href={`/dispatch/new?customer=${o.customer_id}`} className="btn-primary">
                Dispatch {tot.ready} pcs
              </Link>
            )}
          </>
        )}
        <PrintButton />
        {admin && o.status === "open" && (
          <ConfirmButton action={cancelOrder.bind(null, id)} confirm="Cancel this order? Reserved pieces go back to free stock." className="btn-ghost text-red-600">
            Cancel order
          </ConfirmButton>
        )}
        {admin && o.status === "cancelled" && <ConfirmButton action={reopenOrder.bind(null, id)}>Reopen</ConfirmButton>}
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Mini label="Ordered" v={tot.qty} />
        <Mini label="Dispatched" v={tot.dispatched} />
        <Mini label="Ready to send" v={tot.ready} tone="text-sky-700" />
        <Mini label="Still pending" v={tot.pending} tone="text-amber-600" />
        {admin && <Mini label="Order value" v={money(value)} />}
      </div>
      {o.notes && <p className="card-pad mb-4 text-sm">📝 {o.notes}</p>}

      <h2 className="h2 mb-2">Order</h2>
      <div className="mb-6">
        <DataTable columns={orderCols} rows={ordered} fileName={`order-${o.order_no}`} searchable={false} maxHeight="none" />
      </div>
      {ready.length > 0 && (
        <>
          <h2 className="h2 mb-2">Ready to dispatch (reserved)</h2>
          <div className="mb-6">
            <DataTable columns={sizeOnly} rows={ready} fileName={`order-${o.order_no}-ready`} searchable={false} maxHeight="none" />
          </div>
        </>
      )}
      {pending.length > 0 && tot.pending !== tot.qty && (
        <>
          <h2 className="h2 mb-2">Still pending by size</h2>
          <div className="mb-6">
            <DataTable columns={sizeOnly} rows={pending} fileName={`order-${o.order_no}-pending`} searchable={false} maxHeight="none" />
          </div>
        </>
      )}
      {dispatches.length > 0 && (
        <>
          <h2 className="h2 mb-2">Dispatches</h2>
          <DataTable
            columns={[
              { key: "bill_no", label: "Bill no", hrefKey: "href", bold: true },
              { key: "dispatch_date", label: "Date", type: "date" },
              { key: "qty", label: "Pcs", type: "int", sum: true },
              ...(admin ? ([{ key: "amount", label: "Amount", type: "money", sum: true }] as Column[]) : []),
            ]}
            rows={dispatches.map((d) => ({ ...d, href: `/dispatch/${d.id}` }))}
            searchable={false}
            maxHeight="none"
          />
        </>
      )}
    </>
  );
}

function Mini({ label, v, tone = "" }: { label: string; v: React.ReactNode; tone?: string }) {
  return (
    <div className="card px-3 py-2">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className={`text-xl font-bold tabular-nums ${tone}`}>{v}</p>
    </div>
  );
}

import Link from "next/link";
import { DispatchForm, type ReadyLine } from "@/components/DispatchForm";
import { PageHeader } from "@/components/PageHeader";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/dates";
import { nextNo, sql } from "@/lib/db";

export const metadata = { title: "New dispatch" };

export default async function NewDispatchPage({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const me = await requireUser();
  const admin = me.role === "admin";
  const customerId = Number((await searchParams).customer) || null;
  const [customers, billNo] = await Promise.all([
    sql`SELECT c.id, c.name, sum(ls.ready)::int AS ready FROM line_status ls JOIN customers c ON c.id = ls.customer_id
        WHERE ls.ready > 0 GROUP BY c.id ORDER BY c.name`,
    nextNo("dispatches"),
  ]);
  const lines = customerId
    ? await sql`SELECT ls.id, ls.order_id, ls.order_no, ls.order_date, ls.variant_id, ls.category_id, ls.size, ls.ready, ls.rate,
                       vi.code, vi.colour, c.name AS category
                FROM line_status ls JOIN variant_info vi ON vi.id = ls.variant_id JOIN categories c ON c.id = ls.category_id
                WHERE ls.customer_id = ${customerId} AND ls.ready > 0
                ORDER BY ls.order_date, ls.order_id, vi.design_no, vi.variant_no, c.sort, ls.size`
    : [];
  const safe = lines.map((l) => (admin ? l : { ...l, rate: undefined })) as ReadyLine[];
  const [pendingNotReady] = customerId
    ? await sql`SELECT coalesce(sum(to_make), 0)::int AS n FROM line_status WHERE customer_id = ${customerId}`
    : [{ n: 0 }];
  return (
    <>
      <PageHeader title="New dispatch" sub="Send reserved pieces to the customer. Only pieces marked 'dispatch pending' can be sent." back={{ href: "/dispatch", label: "Dispatches" }} />
      {!customers.length && (
        <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Nothing is ready to dispatch. First{" "}
          <Link href="/allocate" className="link">
            reserve free stock
          </Link>{" "}
          for customer orders.
        </p>
      )}
      {customerId && pendingNotReady.n > 0 && (
        <p className="mb-3 text-sm text-muted">
          This customer has {pendingNotReady.n} more pcs on order that are not reserved yet.{" "}
          <Link href={`/allocate?customer=${customerId}`} className="link">
            Reserve from stock
          </Link>
        </p>
      )}
      <DispatchForm key={customerId ?? 0} customers={customers as any} customerId={customerId} lines={safe} billNo={billNo} today={today()} admin={admin} />
    </>
  );
}

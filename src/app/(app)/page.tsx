import Link from "next/link";
import { DueDays } from "@/components/DueDays";
import { Icon } from "@/components/Icon";
import { Stat } from "@/components/PageHeader";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/dates";
import { sql } from "@/lib/db";
import { money } from "@/lib/format";

export const metadata = { title: "Dashboard" };

export default async function Dashboard() {
  const me = await requireUser();
  const admin = me.role === "admin";
  const [[k], slips, ready, designer, topDesigns, recent] = await Promise.all([
    sql`SELECT
          (SELECT coalesce(sum(pending), 0)::int FROM line_status) AS pending,
          (SELECT count(DISTINCT order_id)::int FROM line_status WHERE pending > 0) AS pending_orders,
          (SELECT coalesce(sum(ready), 0)::int FROM line_status) AS ready,
          (SELECT count(DISTINCT customer_id)::int FROM line_status WHERE ready > 0) AS ready_customers,
          (SELECT coalesce(sum(pending), 0)::int FROM stitch_status) AS at_tailor,
          (SELECT count(DISTINCT s.id)::int FROM stitch_orders s JOIN stitch_status st ON st.stitch_order_id = s.id
             WHERE s.status = 'open' AND st.pending > 0 AND s.due_date < CURRENT_DATE) AS overdue_slips,
          (SELECT count(*)::int FROM cloth_orders WHERE status = 'at_designer') AS at_designer,
          (SELECT count(*)::int FROM cloth_orders WHERE status = 'at_designer' AND design_due < CURRENT_DATE) AS designer_late,
          (SELECT coalesce(sum(to_issue), 0)::int FROM cloth_line_status WHERE status = 'received') AS cloth_ready,
          (SELECT coalesce(sum(free), 0)::int FROM item_stock WHERE free > 0) AS free,
          (SELECT count(*)::int FROM item_plan WHERE short > 0) AS short_items,
          (SELECT coalesce(sum(short), 0)::int FROM item_plan) AS short_pcs,
          (SELECT coalesce(sum(pending * rate), 0) FROM line_status) AS pending_value,
          (SELECT coalesce(sum(total), 0) FROM dispatches) - (SELECT coalesce(sum(amount), 0) FROM payments) AS outstanding,
          (SELECT coalesce(sum(total), 0) FROM dispatches WHERE date_trunc('month', dispatch_date) = date_trunc('month', CURRENT_DATE)) AS month_sales`,
    sql`SELECT s.id, s.slip_no, s.due_date, v.name AS tailor, sum(st.pending)::int AS pending
        FROM stitch_orders s JOIN vendors v ON v.id = s.tailor_id JOIN stitch_status st ON st.stitch_order_id = s.id
        WHERE s.status = 'open' GROUP BY s.id, v.name HAVING sum(st.pending) > 0 ORDER BY s.due_date LIMIT 8`,
    sql`SELECT c.id, c.name, sum(ls.ready)::int AS ready FROM line_status ls JOIN customers c ON c.id = ls.customer_id
        WHERE ls.ready > 0 GROUP BY c.id ORDER BY sum(ls.ready) DESC LIMIT 8`,
    sql`SELECT co.id, co.order_no, co.design_due, dv.name AS designer, sum(cl.pcs)::int AS pcs
        FROM cloth_orders co LEFT JOIN vendors dv ON dv.id = co.design_vendor_id LEFT JOIN cloth_order_lines cl ON cl.cloth_order_id = co.id
        WHERE co.status = 'at_designer' GROUP BY co.id, dv.name ORDER BY co.design_due NULLS LAST LIMIT 8`,
    sql`SELECT vi.design_id, vi.code, vi.colour, sum(ls.pending)::int AS pending, sum(ls.ready)::int AS ready
        FROM line_status ls JOIN variant_info vi ON vi.id = ls.variant_id WHERE ls.pending > 0
        GROUP BY vi.design_id, vi.code, vi.colour ORDER BY sum(ls.pending) DESC LIMIT 10`,
    sql`SELECT o.id, o.order_no, o.order_date, c.name AS customer, sum(ol.qty)::int AS qty
        FROM customer_orders o JOIN customers c ON c.id = o.customer_id JOIN order_lines ol ON ol.order_id = o.id
        WHERE o.status = 'open' GROUP BY o.id, c.name ORDER BY o.created_at DESC LIMIT 8`,
  ]);

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h1">Good day, {me.name.split(" ")[0]}</h1>
          <p className="muted">{fmtDate(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }))} · here is what needs attention.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/orders/new" className="btn-primary">
            <Icon name="plus" size={16} /> Customer order
          </Link>
          <Link href="/cloth/new" className="btn-secondary">
            Cloth order
          </Link>
          <Link href="/stitch/new" className="btn-secondary">
            Stitch slip
          </Link>
          <Link href="/dispatch/new" className="btn-secondary">
            Dispatch
          </Link>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Stat label="Orders pending" value={k.pending} sub={`${k.pending_orders} orders`} href="/reports?r=design" tone="amber" />
        <Stat label="Dispatch pending" value={k.ready} sub={`${k.ready_customers} customers`} href="/dispatch" tone="blue" />
        <Stat label="With tailors" value={k.at_tailor} sub={k.overdue_slips ? `${k.overdue_slips} slips overdue` : "none overdue"} href="/stitch" tone={k.overdue_slips ? "red" : "default"} />
        <Stat label="At designer" value={k.at_designer} sub={k.designer_late ? `${k.designer_late} late` : "cloth orders"} href="/cloth?show=designer" tone={k.designer_late ? "red" : "default"} />
        <Stat label="Cloth ready to stitch" value={k.cloth_ready} sub="pcs" href="/cloth?show=ready" tone="green" />
        <Stat label="In stock" value={k.free} sub="pcs" href="/stock" />
        <Stat label="Cloth short" value={k.short_pcs} sub={`${k.short_items} design colours`} href="/reports?r=shortage" tone={k.short_items ? "red" : "default"} />
      </div>
      {admin && (
        <div className="mb-5 grid gap-3 sm:grid-cols-3">
          <Stat label="Pending order value" value={money(k.pending_value)} href="/reports?r=customer" />
          <Stat label="Dispatched this month" value={money(k.month_sales)} href="/dispatch" />
          <Stat label="Outstanding from customers" value={money(k.outstanding)} href="/reports?r=customers" tone={k.outstanding > 0 ? "red" : "default"} />
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Tailors — due first" href="/stitch" empty="Nothing with tailors.">
          {slips.map((s) => (
            <Row key={s.id} href={`/stitch/${s.id}`} left={<><b>Slip {s.slip_no}</b> · {s.tailor}</>} mid={<DueDays date={s.due_date} />} right={`${s.pending} pcs`} />
          ))}
        </Panel>
        <Panel title="Ready to dispatch" href="/dispatch" empty="Nothing ready to send yet.">
          {ready.map((r) => (
            <Row key={r.id} href={`/dispatch/new?customer=${r.id}`} left={<b>{r.name}</b>} mid="" right={`${r.ready} pcs →`} />
          ))}
        </Panel>
        <Panel title="Most pending designs" href="/reports?r=design" empty="No pending orders.">
          {topDesigns.map((d) => (
            <Row
              key={d.code}
              href={`/designs/${d.design_id}`}
              left={<><b>{d.code}</b> <span className="text-muted">{d.colour}</span></>}
              mid={d.ready ? <span className="text-sky-700">{d.ready} ready</span> : ""}
              right={`${d.pending} pcs`}
            />
          ))}
        </Panel>
        <Panel title="Cloth at designer" href="/cloth?show=designer" empty="No cloth at designers.">
          {designer.map((d) => (
            <Row key={d.id} href={`/cloth/${d.id}`} left={<><b>{d.order_no}</b> · {d.designer ?? "—"}</>} mid={d.design_due ? <DueDays date={d.design_due} /> : <span className="text-muted">no due date</span>} right={`${d.pcs ?? 0} pcs`} />
          ))}
        </Panel>
        <Panel title="Latest customer orders" href="/orders" empty="No orders yet.">
          {recent.map((o) => (
            <Row key={o.id} href={`/orders/${o.id}`} left={<><b>{o.order_no}</b> · {o.customer}</>} mid={<span className="text-muted">{fmtDate(o.order_date)}</span>} right={`${o.qty} pcs`} />
          ))}
        </Panel>
      </div>
    </>
  );
}

function Panel({ title, href, empty, children }: { title: string; href: string; empty: string; children: React.ReactNode[] }) {
  return (
    <section className="card">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <h2 className="h2">{title}</h2>
        <Link href={href} className="text-xs font-semibold text-brand-700 hover:underline">
          View all →
        </Link>
      </div>
      <div className="divide-y divide-line">{children.length ? children : <p className="px-4 py-6 text-center text-sm text-muted">{empty}</p>}</div>
    </section>
  );
}

function Row({ href, left, mid, right }: { href: string; left: React.ReactNode; mid: React.ReactNode; right: React.ReactNode }) {
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-2 text-sm hover:bg-ground">
      <span className="min-w-0 flex-1 truncate">{left}</span>
      <span className="text-xs">{mid}</span>
      <span className="w-20 text-right font-semibold tabular-nums">{right}</span>
    </Link>
  );
}

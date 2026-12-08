import { DataTable, type Column } from "@/components/DataTable";
import { PageHeader } from "@/components/PageHeader";
import { Tabs } from "@/components/Tabs";
import { requireUser } from "@/lib/auth";
import { daysLeft } from "@/lib/dates";
import { sql } from "@/lib/db";
import { pivotSizes, sizeCols, sizeFields } from "@/lib/pivot";
import { customerSummary, itemPipeline } from "@/lib/queries";

export const metadata = { title: "Reports" };

const REPORTS = [
  { key: "design", label: "Pending by design", help: "Customer demand for each design colour against stock and everything in production." },
  { key: "customer", label: "Pending by customer", help: "Pieces still to be sent to each customer." },
  { key: "tostitch", label: "Need to stitch", help: "Size-wise pieces still needed: pending orders minus free stock minus pieces already with tailors." },
  { key: "shortage", label: "Cloth shortage", help: "Designs where customer orders are more than the pieces planned from cloth ordered so far — order more cloth." },
  { key: "tailors", label: "Pending with tailors", help: "Pieces given to each tailor and not yet returned." },
  { key: "designer", label: "At designer", help: "Cloth lying with design (job work) vendors." },
  { key: "dispatch", label: "Dispatch pending", help: "Reserved pieces waiting to be sent, size-wise." },
  { key: "customers", label: "Customer summary", help: "Orders, dispatches and money per customer." },
] as const;

type Key = (typeof REPORTS)[number]["key"];

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const me = await requireUser();
  const admin = me.role === "admin";
  const r = ((await searchParams).r ?? "design") as Key;
  const rep = REPORTS.find((x) => x.key === r) ?? REPORTS[0];
  const head: Column[] = [
    { key: "code", label: "Design", bold: true, hrefKey: "dh", sticky: true, width: 76 },
    { key: "colour", label: "Colour" },
    { key: "category", label: "Category" },
  ];
  let cols: Column[] = [];
  let rows: Record<string, any>[] = [];

  if (rep.key === "design" || rep.key === "shortage") {
    const all: Record<string, any>[] = (await itemPipeline()).map((p) => ({ ...p, dh: `/designs/${p.design_id}` }));
    if (rep.key === "design") {
      rows = all.filter((p) => p.pending > 0);
      cols = [
        ...head,
        { key: "customers", label: "Parties", type: "int" },
        { key: "ordered", label: "Ordered", type: "int", sum: true },
        { key: "dispatched", label: "Sent", type: "int", sum: true, blankZero: true },
        { key: "pending", label: "Pending", type: "int", sum: true, bold: true },
        { key: "ready", label: "Reserved", type: "int", sum: true, blankZero: true },
        { key: "to_make", label: "Not reserved", type: "int", sum: true, blankZero: true },
        { key: "free", label: "Free stock", type: "int", sum: true, blankZero: true },
        { key: "at_tailor", label: "At tailor", type: "int", sum: true, blankZero: true },
        { key: "ready_to_stitch", label: "Cloth ready", type: "int", sum: true, blankZero: true },
        { key: "in_cloth", label: "Cloth ordered", type: "int", sum: true, blankZero: true },
        { key: "short", label: "Cloth short", type: "int", sum: true, blankZero: true, bold: true },
      ];
    } else {
      rows = all.filter((p) => p.short > 0);
      cols = [
        ...head,
        { key: "ordered", label: "Customer orders (pcs)", type: "int", sum: true },
        { key: "supply", label: "Pcs from cloth / stock", type: "int", sum: true },
        { key: "short", label: "Short by (pcs)", type: "int", sum: true, bold: true },
        { key: "pending", label: "Still to dispatch", type: "int", sum: true },
      ];
    }
  } else if (rep.key === "customer" || rep.key === "customers") {
    const all: Record<string, any>[] = (await customerSummary()).map((c) => ({ ...c, href: `/customers/${c.id}` }));
    rows = rep.key === "customer" ? all.filter((c) => c.pending > 0) : all.filter((c) => c.ordered > 0 || c.billed > 0 || c.paid > 0);
    cols = [
      { key: "name", label: "Customer", hrefKey: "href", bold: true, width: 200 },
      { key: "city", label: "City" },
      { key: "orders", label: "Open orders", type: "int", sum: true, blankZero: true },
      { key: "ordered", label: "Ordered", type: "int", sum: true },
      { key: "dispatched", label: "Dispatched", type: "int", sum: true, blankZero: true },
      { key: "ready", label: "Ready to send", type: "int", sum: true, blankZero: true },
      { key: "pending", label: "Pending", type: "int", sum: true, bold: true, blankZero: true },
      ...(admin
        ? ([
            { key: "pending_value", label: "Pending ₹", type: "money", sum: true, blankZero: true },
            ...(rep.key === "customers"
              ? [
                  { key: "billed", label: "Billed", type: "money", sum: true, blankZero: true },
                  { key: "paid", label: "Paid", type: "money", sum: true, blankZero: true },
                  { key: "balance", label: "Balance", type: "money", sum: true, bold: true, blankZero: true },
                  { key: "last_dispatch", label: "Last bill", type: "date" },
                ]
              : []),
          ] as Column[])
        : []),
    ];
  } else if (rep.key === "tostitch") {
    const lines = await sql`
      WITH need AS (SELECT variant_id, category_id, size, sum(to_make)::int AS q FROM line_status GROUP BY 1, 2, 3 HAVING sum(to_make) > 0),
           fr AS (SELECT variant_id, category_id, size, free FROM item_stock),
           tl AS (SELECT variant_id, category_id, size, sum(pending)::int AS q FROM stitch_status GROUP BY 1, 2, 3)
      SELECT n.variant_id, n.category_id, n.size, n.q - greatest(coalesce(fr.free, 0), 0) - coalesce(tl.q, 0) AS qty,
             vi.code, vi.colour, vi.design_id, c.name AS category
      FROM need n LEFT JOIN fr USING (variant_id, category_id, size) LEFT JOIN tl USING (variant_id, category_id, size)
      JOIN variant_info vi ON vi.id = n.variant_id JOIN categories c ON c.id = n.category_id
      WHERE n.q - greatest(coalesce(fr.free, 0), 0) - coalesce(tl.q, 0) > 0
      ORDER BY vi.design_no DESC, vi.variant_no, c.sort`;
    const cloth = await sql`SELECT variant_id, category_id, sum(to_issue) FILTER (WHERE status = 'received')::int AS ready, sum(to_issue) FILTER (WHERE status IN ('ordered', 'at_designer'))::int AS coming
                            FROM cloth_line_status GROUP BY 1, 2`;
    const cm = new Map(cloth.map((c) => [`${c.variant_id}:${c.category_id}`, c]));
    rows = pivotSizes(lines as any[]).map((p) => {
      const c = cm.get(`${p.first.variant_id}:${p.first.category_id}`);
      return { code: p.first.code, colour: p.first.colour, category: p.first.category, dh: `/designs/${p.first.design_id}`, ...sizeFields(p.sizes), total: p.total, cloth_ready: c?.ready ?? 0, cloth_coming: c?.coming ?? 0 };
    });
    cols = [
      ...head,
      ...sizeCols(),
      { key: "total", label: "Total", type: "int", sum: true, bold: true },
      { key: "cloth_ready", label: "Cloth ready (pcs)", type: "int", sum: true, blankZero: true },
      { key: "cloth_coming", label: "Cloth coming (pcs)", type: "int", sum: true, blankZero: true },
    ];
  } else if (rep.key === "tailors") {
    rows = await sql`
      SELECT v.id, v.name, v.phone,
             count(DISTINCT s.id) FILTER (WHERE st.pending > 0)::int AS slips,
             coalesce(sum(st.pending), 0)::int AS pending,
             count(DISTINCT s.id) FILTER (WHERE st.pending > 0 AND s.due_date < CURRENT_DATE)::int AS overdue_slips,
             coalesce(sum(st.pending) FILTER (WHERE s.due_date < CURRENT_DATE), 0)::int AS overdue_pcs,
             min(s.due_date) FILTER (WHERE st.pending > 0) AS next_due
      FROM vendors v JOIN stitch_orders s ON s.tailor_id = v.id AND s.status = 'open' JOIN stitch_status st ON st.stitch_order_id = s.id
      WHERE v.kind = 'tailor' GROUP BY v.id HAVING sum(st.pending) > 0 ORDER BY sum(st.pending) DESC`;
    rows = rows.map((t) => ({ ...t, href: `/vendors/${t.id}` }));
    cols = [
      { key: "name", label: "Tailor", hrefKey: "href", bold: true, width: 180 },
      { key: "phone", label: "Phone" },
      { key: "slips", label: "Open slips", type: "int", sum: true },
      { key: "pending", label: "Pcs pending", type: "int", sum: true, bold: true },
      { key: "overdue_slips", label: "Overdue slips", type: "int", sum: true, blankZero: true },
      { key: "overdue_pcs", label: "Overdue pcs", type: "int", sum: true, blankZero: true },
      { key: "next_due", label: "Earliest due", type: "date" },
    ];
  } else if (rep.key === "designer") {
    rows = await sql`
      SELECT co.id, co.order_no, co.sent_date, co.design_due, co.job_no, co.fabric, dv.name AS designer, dv.id AS dv_id, cv.name AS cloth_vendor,
             string_agg(vi.code, ', ' ORDER BY vi.design_no, vi.variant_no) AS designs, sum(cl.meters) AS meters, sum(cl.pcs)::int AS pcs
      FROM cloth_orders co LEFT JOIN vendors dv ON dv.id = co.design_vendor_id JOIN vendors cv ON cv.id = co.cloth_vendor_id
      LEFT JOIN cloth_order_lines cl ON cl.cloth_order_id = co.id LEFT JOIN variant_info vi ON vi.id = cl.variant_id
      WHERE co.status = 'at_designer' GROUP BY co.id, dv.id, cv.name ORDER BY co.design_due NULLS LAST`;
    rows = rows.map((x) => {
      const d = daysLeft(x.design_due);
      return { ...x, href: `/cloth/${x.id}`, dvh: x.dv_id ? `/vendors/${x.dv_id}` : undefined, days_left: d, state: d === null ? "" : d < 0 ? "Late" : d <= 1 ? "Due soon" : "On time" };
    });
    cols = [
      { key: "designer", label: "Design vendor", hrefKey: "dvh", bold: true },
      { key: "order_no", label: "Cloth order", hrefKey: "href" },
      { key: "job_no", label: "Job no" },
      { key: "cloth_vendor", label: "Cloth from" },
      { key: "fabric", label: "Fabric" },
      { key: "designs", label: "Designs" },
      { key: "meters", label: "Metres", type: "int", sum: true },
      { key: "pcs", label: "Pcs", type: "int", sum: true },
      { key: "sent_date", label: "Sent", type: "date" },
      { key: "design_due", label: "Due", type: "date" },
      { key: "days_left", label: "Days left", type: "int" },
      { key: "state", label: "", type: "badge", tones: { Late: "red", "Due soon": "amber", "On time": "green" } },
    ];
  } else if (rep.key === "dispatch") {
    const lines = await sql`SELECT ls.variant_id, ls.category_id, ls.size, ls.ready AS qty, ls.customer_id, cu.name AS customer, vi.code, vi.colour, vi.design_id, c.name AS category
                            FROM line_status ls JOIN customers cu ON cu.id = ls.customer_id JOIN variant_info vi ON vi.id = ls.variant_id
                            JOIN categories c ON c.id = ls.category_id WHERE ls.ready > 0 ORDER BY cu.name, vi.design_no, vi.variant_no`;
    rows = pivotSizes(lines as any[], "qty", (l: any) => String(l.customer_id)).map((p) => ({
      customer: p.first.customer,
      ch: `/dispatch/new?customer=${p.first.customer_id}`,
      code: p.first.code,
      dh: `/designs/${p.first.design_id}`,
      colour: p.first.colour,
      category: p.first.category,
      ...sizeFields(p.sizes),
      total: p.total,
    }));
    cols = [{ key: "customer", label: "Customer", hrefKey: "ch", bold: true, width: 160 }, ...head.map((h) => ({ ...h, sticky: false })), ...sizeCols(), { key: "total", label: "Total", type: "int", sum: true, bold: true }];
  }

  return (
    <>
      <PageHeader title="Reports" sub={rep.help} />
      <Tabs active={rep.key} tabs={REPORTS.map((x) => ({ key: x.key, label: x.label, href: `/reports?r=${x.key}` }))} />
      <DataTable columns={cols} rows={rows} fileName={`report-${rep.key}`} empty="Nothing to show — all clear." />
    </>
  );
}

import Link from "next/link";
import { DataTable, type Column } from "@/components/DataTable";
import { PageHeader } from "@/components/PageHeader";
import { Tabs } from "@/components/Tabs";
import { daysLeft } from "@/lib/dates";
import { CLOTH_TONES, clothState } from "@/lib/status";
import { sql } from "@/lib/db";
import { quickClothStatus } from "@/app/actions/production";

export const metadata = { title: "Cloth & design" };

export default async function ClothPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const show = (await searchParams).show ?? "open";
  const rows = await sql`
    SELECT co.id, co.order_no, co.order_date, co.status, co.fabric, co.job_no, co.challan_no, co.design_due, co.sent_date, co.received_date,
           cv.name AS cloth_vendor, dv.name AS design_vendor, cv.id AS cv_id, dv.id AS dv_id,
           string_agg(vi.code, ', ' ORDER BY vi.design_no, vi.variant_no) AS designs,
           coalesce(sum(cl.meters), 0) AS meters, coalesce(sum(cl.pcs), 0)::int AS pcs,
           coalesce(sum(cl.issued), 0)::int AS issued, coalesce(sum(cl.to_issue), 0)::int AS to_issue
    FROM cloth_orders co JOIN vendors cv ON cv.id = co.cloth_vendor_id LEFT JOIN vendors dv ON dv.id = co.design_vendor_id
    LEFT JOIN cloth_line_status cl ON cl.cloth_order_id = co.id LEFT JOIN variant_info vi ON vi.id = cl.variant_id
    GROUP BY co.id, cv.id, dv.id ORDER BY co.order_date DESC, co.id DESC`;
  const all = rows.map((r) => {
    const state = clothState(r as any);
    const left = r.status === "at_designer" ? daysLeft(r.design_due) : null;
    // The one next step for this order, as a button in the list.
    let next = "";
    let nextHref: string | undefined;
    if (r.status === "ordered") {
      next = r.dv_id ? "Mark at designer" : "Send to designer →";
      if (!r.dv_id) nextHref = `/cloth/${r.id}`;
    } else if (r.status === "at_designer") next = "Mark design received";
    else if (r.status === "received" && r.to_issue > 0) {
      next = "Give to tailor →";
      nextHref = `/stitch/new?cloth=${r.id}`;
    }
    return {
      ...r,
      state,
      href: `/cloth/${r.id}`,
      cvh: `/vendors/${r.cv_id}`,
      dvh: r.dv_id ? `/vendors/${r.dv_id}` : undefined,
      days_left: left,
      next,
      nextHref,
      arg: `${r.id}:${r.status === "ordered" ? "at_designer" : "received"}`,
    };
  });
  const open = (s: string) => s !== "Cancelled" && s !== "All given to tailor";
  const filtered = all.filter((r) =>
    show === "open" ? open(r.state) : show === "designer" ? r.state.includes("designer") : show === "ready" ? r.state === "Ready to stitch" : true,
  );
  const cols: Column[] = [
    { key: "order_no", label: "Order no", hrefKey: "href", bold: true },
    { key: "order_date", label: "Date", type: "date" },
    { key: "state", label: "Status", type: "badge", tones: CLOTH_TONES },
    { key: "next", label: "Next step", type: "action", hrefKey: "nextHref", argKey: "arg" },
    { key: "designs", label: "Designs" },
    { key: "pcs", label: "Pcs planned", type: "int", sum: true },
    { key: "to_issue", label: "Pcs to give tailor", type: "int", sum: true, blankZero: true },
    { key: "design_vendor", label: "Design vendor", hrefKey: "dvh" },
    { key: "design_due", label: "Design due", type: "date" },
    { key: "days_left", label: "Days left", type: "int" },
    { key: "cloth_vendor", label: "Cloth vendor", hrefKey: "cvh" },
    { key: "fabric", label: "Fabric" },
    { key: "job_no", label: "Job no" },
    { key: "meters", label: "Metres", type: "int", sum: true },
  ];

  const n = (f: (r: (typeof all)[number]) => boolean) => all.filter(f).length;
  return (
    <>
      <PageHeader title="Cloth & design" sub="Cloth orders, their designer (job work) status and pieces still to give for stitching.">
        <Link href="/cloth/new" className="btn-primary">
          + New cloth order
        </Link>
      </PageHeader>
      <Tabs
        active={show}
        tabs={[
          { key: "open", label: "In progress", href: "/cloth?show=open", count: n((r) => open(r.state)) },
          { key: "designer", label: "At designer", href: "/cloth?show=designer", count: n((r) => r.state.includes("designer")) },
          { key: "ready", label: "Ready to stitch", href: "/cloth?show=ready", count: n((r) => r.state === "Ready to stitch") },
          { key: "all", label: "All", href: "/cloth?show=all", count: all.length },
        ]}
      />
      <DataTable
        onAction={quickClothStatus}
        columns={cols}
        rows={filtered}
        fileName={`cloth-${show}`}
        empty="No cloth orders yet. Use “+ New cloth order” when you buy cloth. Stitch slips given without a cloth order are listed under Stitching."
      />
    </>
  );
}

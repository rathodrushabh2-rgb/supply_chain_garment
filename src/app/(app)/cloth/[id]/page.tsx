import Link from "next/link";
import { notFound } from "next/navigation";
import { clothReceived, clothSentToDesigner, setClothStatus } from "@/app/actions/production";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { ConfirmButton } from "@/components/ConfirmButton";
import { DataTable, TONES, type Column } from "@/components/DataTable";
import { DueDays } from "@/components/DueDays";
import { PageHeader } from "@/components/PageHeader";
import { VendorInput } from "@/components/VendorInput";
import { requireUser } from "@/lib/auth";
import { fmtDate, today } from "@/lib/dates";
import { sql } from "@/lib/db";
import { getVendors } from "@/lib/refs";
import { CLOTH_TONES, clothState } from "@/lib/status";

export default async function ClothOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const admin = me.role === "admin";
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [[o], lines, slips, designVendors] = await Promise.all([
    sql`SELECT co.*, cv.name AS cloth_vendor, dv.name AS design_vendor FROM cloth_orders co JOIN vendors cv ON cv.id = co.cloth_vendor_id
        LEFT JOIN vendors dv ON dv.id = co.design_vendor_id WHERE co.id = ${id}`,
    sql`SELECT cl.*, vi.code, vi.colour, c.name AS category FROM cloth_line_status cl JOIN variant_info vi ON vi.id = cl.variant_id
        JOIN categories c ON c.id = cl.category_id WHERE cl.cloth_order_id = ${id} ORDER BY vi.design_no, vi.variant_no, c.sort`,
    sql`SELECT s.id, s.slip_no, s.issue_date, s.due_date, s.status, v.name AS tailor, coalesce(sum(st.issued), 0)::int AS issued, coalesce(sum(st.pending), 0)::int AS pending
        FROM stitch_orders s JOIN vendors v ON v.id = s.tailor_id LEFT JOIN stitch_status st ON st.stitch_order_id = s.id
        WHERE s.cloth_order_id = ${id} GROUP BY s.id, v.name ORDER BY s.issue_date`,
    getVendors("design"),
  ]);
  if (!o) notFound();
  const toIssue = lines.reduce((t, l) => t + l.to_issue, 0);
  const state = clothState({ status: o.status, design_due: o.design_due, to_issue: toIssue });

  const cols: Column[] = [
    { key: "code", label: "Design", bold: true },
    { key: "colour", label: "Colour" },
    { key: "category", label: "Category" },
    { key: "meters", label: "Metres", type: "int", sum: true },
    { key: "pcs", label: "Pcs planned", type: "int", sum: true },
    { key: "issued", label: "Given to tailor", type: "int", sum: true, blankZero: true },
    { key: "to_issue", label: "Still to give", type: "int", sum: true, blankZero: true, bold: true },
  ];

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            Cloth order {o.order_no} <span className={`badge ${TONES[CLOTH_TONES[state as keyof typeof CLOTH_TONES]]}`}>{state}</span>
          </span>
        }
        sub={`${o.cloth_vendor}${o.fabric ? " · " + o.fabric : ""} · ${fmtDate(o.order_date)}`}
        back={{ href: "/cloth", label: "Cloth & design" }}
      >
        {o.status !== "cancelled" && (
          <Link href={`/cloth/${id}/edit`} className="btn-secondary">
            Edit
          </Link>
        )}
        {o.status === "received" && toIssue > 0 && (
          <Link href={`/stitch/new?cloth=${id}`} className="btn-primary">
            Give for stitching
          </Link>
        )}
        {admin && o.status !== "cancelled" && (
          <ConfirmButton action={setClothStatus.bind(null, id, "cancelled")} confirm="Cancel this cloth order?" className="btn-ghost text-red-600">
            Cancel
          </ConfirmButton>
        )}
        {admin && o.status === "cancelled" && <ConfirmButton action={setClothStatus.bind(null, id, "ordered")}>Reopen</ConfirmButton>}
        {admin && o.status === "received" && (
          <ConfirmButton action={setClothStatus.bind(null, id, "at_designer")} confirm="Move back to 'at designer'?" className="btn-ghost">
            Undo received
          </ConfirmButton>
        )}
      </PageHeader>

      <div className="mb-5 grid gap-3 md:grid-cols-4">
        <Info label="Design vendor" value={o.design_vendor ?? "—"} />
        <Info label="Job no / challan" value={[o.job_no, o.challan_no].filter(Boolean).join(" / ") || "—"} />
        <Info label="Sent to designer" value={o.sent_date ? fmtDate(o.sent_date) : "—"} />
        <Info
          label={o.status === "received" ? "Design received" : "Design due"}
          value={o.status === "received" ? fmtDate(o.received_date) : o.design_due ? <DueDays date={o.design_due} /> : "—"}
        />
      </div>
      {o.notes && <p className="card-pad mb-4 text-sm">📝 {o.notes}</p>}

      {o.status === "ordered" && (
        <section className="card-pad mb-5 border-violet-200 bg-violet-50/40">
          <h2 className="h2 mb-3">Cloth reached the designer?</h2>
          <ActionForm action={clothSentToDesigner} className="grid items-end gap-3 sm:grid-cols-6">
            <input type="hidden" name="id" value={id} />
            <div className="sm:col-span-2">
              <VendorInput name="design_vendor" label="Design vendor" vendors={designVendors} defaultName={o.design_vendor ?? ""} required kindLabel="design vendor" />
            </div>
            <div>
              <label className="label">Date</label>
              <input type="date" name="sent_date" defaultValue={today()} className="input" required />
            </div>
            <div>
              <label className="label">Ready in (days)</label>
              <input name="design_days" inputMode="numeric" className="input" placeholder="e.g. 10" />
            </div>
            <div>
              <label className="label">Job no</label>
              <input name="job_no" defaultValue={o.job_no ?? ""} className="input" />
            </div>
            <SubmitButton>Mark at designer</SubmitButton>
          </ActionForm>
        </section>
      )}
      {(o.status === "ordered" || o.status === "at_designer") && (
        <section className="card-pad mb-5 border-brand-200 bg-brand-50/40">
          <h2 className="h2 mb-3">Design work done and received?</h2>
          <ActionForm action={clothReceived} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="id" value={id} />
            <div>
              <label className="label">Date received</label>
              <input type="date" name="received_date" defaultValue={today()} className="input" required />
            </div>
            <SubmitButton>Mark received — pending stitch</SubmitButton>
          </ActionForm>
        </section>
      )}

      <h2 className="h2 mb-2">Designs on this order</h2>
      <div className="mb-6">
        <DataTable columns={cols} rows={lines} fileName={`cloth-${o.order_no}`} searchable={false} maxHeight="none" />
      </div>

      {slips.length > 0 && (
        <>
          <h2 className="h2 mb-2">Given for stitching</h2>
          <DataTable
            columns={[
              { key: "slip_no", label: "Slip no", hrefKey: "href", bold: true },
              { key: "tailor", label: "Tailor" },
              { key: "issue_date", label: "Given", type: "date" },
              { key: "due_date", label: "Due", type: "date" },
              { key: "issued", label: "Pcs", type: "int", sum: true },
              { key: "pending", label: "Pending", type: "int", sum: true, blankZero: true },
            ]}
            rows={slips.map((s) => ({ ...s, href: `/stitch/${s.id}` }))}
            searchable={false}
            maxHeight="none"
          />
        </>
      )}
    </>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="card px-3 py-2">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-0.5 text-sm font-semibold">{value}</p>
    </div>
  );
}

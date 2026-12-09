import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteReceipt, setStitchStatus } from "@/app/actions/production";
import { ConfirmButton, PrintButton } from "@/components/ConfirmButton";
import { DataTable, TONES, type Column } from "@/components/DataTable";
import { DueDays } from "@/components/DueDays";
import { PageHeader } from "@/components/PageHeader";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/dates";
import { sql } from "@/lib/db";
import { pivotSizes, sizeCols, sizeFields } from "@/lib/pivot";
import { SLIP_TONES, slipState } from "@/lib/status";

export default async function StitchOrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ received?: string }> }) {
  const me = await requireUser();
  const admin = me.role === "admin";
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [[s], lines, receipts] = await Promise.all([
    sql`SELECT s.*, v.name AS tailor, v.phone, co.order_no AS cloth_no, u.name AS by_name FROM stitch_orders s JOIN vendors v ON v.id = s.tailor_id
        LEFT JOIN cloth_orders co ON co.id = s.cloth_order_id LEFT JOIN users u ON u.id = s.created_by WHERE s.id = ${id}`,
    sql`SELECT ss.*, vi.code, vi.colour, c.name AS category FROM stitch_status ss JOIN variant_info vi ON vi.id = ss.variant_id
        JOIN categories c ON c.id = ss.category_id WHERE ss.stitch_order_id = ${id} ORDER BY vi.design_no, vi.variant_no, c.sort, ss.size`,
    sql`SELECT r.id, r.received_date, r.notes, u.name AS by_name, sum(l.qty)::int AS pcs,
               string_agg(vi.code || ' ' || l.size || '×' || l.qty, ', ' ORDER BY vi.code, l.size) AS detail
        FROM stitch_receipts r JOIN stitch_receipt_lines l ON l.receipt_id = r.id JOIN variant_info vi ON vi.id = l.variant_id
        LEFT JOIN users u ON u.id = r.created_by WHERE r.stitch_order_id = ${id} GROUP BY r.id, u.name ORDER BY r.received_date, r.id`,
  ]);
  if (!s) notFound();
  const received = Number((await searchParams).received) || 0;
  // After a receipt: who these designs are now ready for, and what went to stock.
  const [readyFor, [stock]] = received
    ? await Promise.all([
        sql`SELECT cu.id, cu.name, sum(ls.ready)::int AS pcs FROM line_status ls JOIN customers cu ON cu.id = ls.customer_id
            WHERE ls.ready > 0 AND EXISTS (SELECT 1 FROM stitch_lines sl WHERE sl.stitch_order_id = ${id}
              AND sl.variant_id = ls.variant_id AND sl.category_id = ls.category_id AND sl.size = ls.size)
            GROUP BY cu.id ORDER BY min(ls.order_date)`,
        sql`SELECT coalesce(sum(st.free), 0)::int AS free FROM item_stock st WHERE st.free > 0 AND EXISTS (
              SELECT 1 FROM stitch_lines sl WHERE sl.stitch_order_id = ${id} AND sl.variant_id = st.variant_id AND sl.category_id = st.category_id AND sl.size = st.size)`,
      ])
    : [[], [{ free: 0 }]];
  const tot = (k: string) => lines.reduce((t, l) => t + l[k], 0);
  const pending = tot("pending");
  const state = slipState({ status: s.status, due_date: s.due_date, pending });

  const base = (p: any) => ({ code: p.first.code, colour: p.first.colour, category: p.first.category });
  const issued = pivotSizes(lines as any[], "issued").map((p) => {
    const ls = lines.filter((l) => l.variant_id === p.first.variant_id && l.category_id === p.first.category_id);
    return { ...base(p), ...sizeFields(p.sizes), total: p.total, received: ls.reduce((t, l) => t + l.received, 0), pending: ls.reduce((t, l) => t + l.pending, 0) };
  });
  const pend = pivotSizes(lines.filter((l) => l.pending > 0) as any[], "pending").map((p) => ({ ...base(p), ...sizeFields(p.sizes), total: p.total }));
  const head: Column[] = [
    { key: "code", label: "Design", bold: true },
    { key: "colour", label: "Colour" },
    { key: "category", label: "Category" },
  ];

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            Cutting slip {s.slip_no} <span className={`badge ${TONES[SLIP_TONES[state as keyof typeof SLIP_TONES]]}`}>{state}</span>
          </span>
        }
        sub={
          <>
            <Link href={`/vendors/${s.tailor_id}`} className="link">
              {s.tailor}
            </Link>
            {s.phone ? ` · ${s.phone}` : ""} · given {fmtDate(s.issue_date)} · due <DueDays date={s.due_date} done={pending === 0 || s.status !== "open"} />
            {s.cloth_no && (
              <>
                {" "}
                · cloth order{" "}
                <Link href={`/cloth/${s.cloth_order_id}`} className="link">
                  {s.cloth_no}
                </Link>
              </>
            )}
          </>
        }
        back={{ href: "/stitch", label: "Stitching" }}
      >
        {s.status === "open" && pending > 0 && (
          <Link href={`/stitch/${id}/receive`} className="btn-primary">
            Receive pieces
          </Link>
        )}
        {s.status !== "cancelled" && (
          <Link href={`/stitch/${id}/edit`} className="btn-secondary">
            Edit
          </Link>
        )}
        <PrintButton label="Print slip" />
        {s.status === "open" && pending > 0 && tot("received") > 0 && (
          <ConfirmButton action={setStitchStatus.bind(null, id, "closed")} confirm={`Close this slip with ${pending} pcs not returned?`} className="btn-ghost">
            Close short
          </ConfirmButton>
        )}
        {s.status === "closed" && pending > 0 && <ConfirmButton action={setStitchStatus.bind(null, id, "open")}>Reopen</ConfirmButton>}
        {admin && s.status === "open" && tot("received") === 0 && (
          <ConfirmButton action={setStitchStatus.bind(null, id, "cancelled")} confirm="Cancel this slip?" className="btn-ghost text-red-600">
            Cancel
          </ConfirmButton>
        )}
      </PageHeader>
      {received > 0 && (
        <section className="card mb-5 overflow-hidden border-brand-200">
          <div className="bg-brand-50 px-5 py-3 text-[15px] font-semibold text-brand-800">✓ {received} pcs received from {s.tailor}</div>
          <div className="space-y-2 px-5 py-4 text-sm">
            {readyFor.length > 0 ? (
              <>
                <p className="text-muted">Ready to send to customers waiting for these designs (oldest order first):</p>
                <div className="flex flex-wrap gap-2">
                  {readyFor.map((c) => (
                    <Link key={c.id} href={`/dispatch/new?customer=${c.id}`} className="btn-secondary">
                      {c.name} · {c.pcs} pcs <span className="text-brand-700">Dispatch →</span>
                    </Link>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-muted">No customer is waiting for these designs.</p>
            )}
            {stock.free > 0 && (
              <p className="text-muted">
                {stock.free} pcs of these designs are in{" "}
                <Link href="/stock" className="link">
                  stock
                </Link>{" "}
                for future orders.
              </p>
            )}
          </div>
        </section>
      )}
      {s.notes && <p className="card-pad mb-4 text-sm">📝 {s.notes}</p>}

      <h2 className="h2 mb-2">Given to tailor</h2>
      <div className="mb-6">
        <DataTable
          columns={[
            ...head,
            ...sizeCols(),
            { key: "total", label: "Total", type: "int", sum: true, bold: true },
            { key: "received", label: "Received", type: "int", sum: true, blankZero: true },
            { key: "pending", label: "Pending", type: "int", sum: true, blankZero: true, bold: true },
          ]}
          rows={issued}
          fileName={`slip-${s.slip_no}`}
          searchable={false}
          maxHeight="none"
        />
      </div>

      {pend.length > 0 && tot("received") > 0 && (
        <>
          <h2 className="h2 mb-2">Still with tailor</h2>
          <div className="mb-6">
            <DataTable columns={[...head, ...sizeCols(), { key: "total", label: "Total", type: "int", sum: true, bold: true }]} rows={pend} searchable={false} maxHeight="none" />
          </div>
        </>
      )}

      {receipts.length > 0 && (
        <section className="no-print">
          <h2 className="h2 mb-2">Received</h2>
          <div className="card divide-y divide-line">
            {receipts.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                <b className="w-20">{fmtDate(r.received_date)}</b>
                <span className="w-16 font-semibold tabular-nums">{r.pcs} pcs</span>
                <span className="min-w-0 flex-1 truncate text-muted" title={r.detail}>
                  {r.detail}
                </span>
                {r.by_name && <span className="text-xs text-muted">by {r.by_name}</span>}
                {admin && (
                  <ConfirmButton action={deleteReceipt.bind(null, r.id)} confirm="Delete this receipt? The pieces go back to 'pending with tailor'." className="btn-ghost btn-sm text-red-600">
                    Delete
                  </ConfirmButton>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

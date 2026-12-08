import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteDispatch, updateDispatchInfo } from "@/app/actions/dispatch";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { ConfirmButton, PrintButton } from "@/components/ConfirmButton";
import { PageHeader } from "@/components/PageHeader";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/dates";
import { sql } from "@/lib/db";
import { money } from "@/lib/format";
import { pivotSizes } from "@/lib/pivot";
import { SIZES } from "@/lib/sizes";

export default async function DispatchDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ rates?: string }> }) {
  const me = await requireUser();
  const admin = me.role === "admin";
  const showRates = admin && (await searchParams).rates !== "0";
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [[d], lines] = await Promise.all([
    sql`SELECT d.*, c.name AS customer, c.city, c.phone, c.gstin, u.name AS by_name FROM dispatches d JOIN customers c ON c.id = d.customer_id
        LEFT JOIN users u ON u.id = d.created_by WHERE d.id = ${id}`,
    sql`SELECT dl.qty, dl.rate, dl.amount, ol.variant_id, ol.category_id, ol.size, o.order_no, vi.code, vi.colour, c.name AS category
        FROM dispatch_lines dl JOIN order_lines ol ON ol.id = dl.order_line_id JOIN customer_orders o ON o.id = ol.order_id
        JOIN variant_info vi ON vi.id = ol.variant_id JOIN categories c ON c.id = ol.category_id
        WHERE dl.dispatch_id = ${id} ORDER BY vi.design_no, vi.variant_no, c.sort, ol.size`,
  ]);
  if (!d) notFound();
  const rows = pivotSizes(lines as any[], "qty", (l: any) => `${l.rate}:${l.order_no}`);
  const pcs = lines.reduce((t, l) => t + l.qty, 0);

  return (
    <>
      <div className="no-print">
        <PageHeader title={`Dispatch ${d.bill_no}`} sub={`${d.customer} · ${fmtDate(d.dispatch_date)}`} back={{ href: "/dispatch", label: "Dispatches" }}>
          <PrintButton label="Print challan" />
          {admin && (
            <Link href={showRates ? `/dispatch/${id}?rates=0` : `/dispatch/${id}`} className="btn-ghost">
              {showRates ? "Hide rates" : "Show rates"}
            </Link>
          )}
          {admin && (
            <ConfirmButton action={deleteDispatch.bind(null, id)} confirm="Delete this dispatch? The pieces go back to 'ready to dispatch'." className="btn-ghost text-red-600">
              Delete
            </ConfirmButton>
          )}
        </PageHeader>
      </div>

      <article className="card mx-auto max-w-5xl p-6 print:max-w-none print:border-0 print:p-0">
        <header className="mb-4 flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
          <div>
            <p className="text-xl font-extrabold tracking-wide">LOGASS ETHNIC</p>
            <p className="text-xs text-muted">Mfg. of Ethnic Wear</p>
          </div>
          <div className="text-right text-sm">
            <p className="text-base font-bold">{showRates ? "Bill / Challan" : "Delivery challan"}</p>
            <p>
              No. <b>{d.bill_no}</b> · {fmtDate(d.dispatch_date)}
            </p>
          </div>
        </header>
        <div className="mb-4 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <p className="label">To</p>
            <p className="font-semibold">{d.customer}</p>
            <p className="text-muted">{[d.city, d.phone, d.gstin && `GSTIN ${d.gstin}`].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="sm:text-right">
            {d.transport && <p>Transport: {d.transport}</p>}
            {d.lr_no && <p>LR no: {d.lr_no}</p>}
            {d.notes && <p className="text-muted">{d.notes}</p>}
          </div>
        </div>
        <table className="xl">
          <thead>
            <tr>
              <th>Design</th>
              <th>Colour</th>
              <th>Item</th>
              <th>Order</th>
              {SIZES.map((s) => (
                <th key={s} className="!text-center">
                  {s}
                </th>
              ))}
              <th className="!text-right">Pcs</th>
              {showRates && <th className="!text-right">Rate</th>}
              {showRates && <th className="!text-right">Amount</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="font-semibold">{r.first.code}</td>
                <td>{r.first.colour}</td>
                <td>{r.first.category}</td>
                <td className="text-muted">{r.first.order_no}</td>
                {SIZES.map((s) => (
                  <td key={s} className="num !text-center">
                    {r.sizes[s] || ""}
                  </td>
                ))}
                <td className="num font-semibold">{r.total}</td>
                {showRates && <td className="num">{money(r.first.rate)}</td>}
                {showRates && <td className="num">{money(r.total * r.first.rate)}</td>}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4 + SIZES.length} className="text-right">
                Total
              </td>
              <td className="num">{pcs}</td>
              {showRates && <td />}
              {showRates && <td className="num">{money(d.total)}</td>}
            </tr>
          </tfoot>
        </table>
        <footer className="mt-10 flex justify-between text-xs text-muted">
          <span>Receiver&apos;s signature</span>
          <span>For LOGASS ETHNIC</span>
        </footer>
      </article>

      <details className="card-pad no-print mx-auto mt-4 max-w-5xl">
        <summary className="cursor-pointer text-sm font-semibold text-brand-700">Edit bill no, date, transport</summary>
        <ActionForm action={updateDispatchInfo} className="mt-3 grid gap-3 sm:grid-cols-5">
          <input type="hidden" name="id" value={id} />
          <input name="bill_no" defaultValue={d.bill_no} className="input" placeholder="Bill no" />
          <input name="dispatch_date" type="date" defaultValue={d.dispatch_date} className="input" />
          <input name="transport" defaultValue={d.transport ?? ""} className="input" placeholder="Transport" />
          <input name="lr_no" defaultValue={d.lr_no ?? ""} className="input" placeholder="LR no" />
          <input name="notes" defaultValue={d.notes ?? ""} className="input" placeholder="Notes" />
          <SubmitButton>Save</SubmitButton>
        </ActionForm>
        {d.by_name && <p className="mt-2 text-xs text-muted">Entered by {d.by_name}</p>}
      </details>
    </>
  );
}

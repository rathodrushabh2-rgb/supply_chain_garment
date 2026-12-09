import Link from "next/link";
import type { Column } from "@/components/DataTable";
import { ExportButton } from "@/components/ExportButton";
import { PageHeader } from "@/components/PageHeader";
import { Tabs } from "@/components/Tabs";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/dates";
import { sql } from "@/lib/db";
import { pivotSizes } from "@/lib/pivot";
import { SIZES } from "@/lib/sizes";

export const metadata = { title: "Design-wise sheet" };

export default async function ByDesignPage({ searchParams }: { searchParams: Promise<{ q?: string; show?: string }> }) {
  const me = await requireUser();
  const admin = me.role === "admin";
  const sp = await searchParams;
  const show = sp.show === "all" ? "all" : "pending";
  const q = (sp.q ?? "").trim();
  const qtyKey = show === "all" ? "qty" : "pending";

  const lines = await sql`
    SELECT ls.*, vi.code, vi.colour, vi.design_no, vi.variant_no, c.name AS category, c.sort, cu.name AS customer, cu.city
    FROM line_status ls JOIN variant_info vi ON vi.id = ls.variant_id JOIN categories c ON c.id = ls.category_id
    JOIN customers cu ON cu.id = ls.customer_id
    WHERE (${show} = 'all' AND ls.order_status = 'open' OR ls.pending > 0)
      AND (${q} = '' OR vi.code LIKE ${q + "%"} OR vi.design_no::text = ${q} OR cu.name ILIKE ${"%" + q + "%"})
    ORDER BY vi.design_no DESC, vi.variant_no, c.sort, ls.order_date, ls.order_id`;

  // Stock and tailor figures per item, shown on each design bar.
  const [stock, tailor] = await Promise.all([
    sql`SELECT variant_id, category_id, sum(free)::int AS free FROM item_stock GROUP BY 1, 2`,
    sql`SELECT variant_id, category_id, sum(pending)::int AS n FROM stitch_status GROUP BY 1, 2`,
  ]);
  const key = (r: any) => `${r.variant_id}:${r.category_id}`;
  const freeMap = new Map(stock.map((r) => [key(r), r.free]));
  const tailorMap = new Map(tailor.map((r) => [key(r), r.n]));

  type Grp = { key: string; code: string; colour: string; category: string; rows: ReturnType<typeof pivotSizes<any>>; sizes: Record<number, number>; total: number };
  const groups: Grp[] = [];
  for (const l of lines) {
    const k = key(l);
    let g = groups[groups.length - 1];
    if (!g || g.key !== k) groups.push((g = { key: k, code: l.code, colour: l.colour, category: l.category, rows: [], sizes: {}, total: 0 }));
  }
  for (const g of groups) {
    const ls = lines.filter((l) => key(l) === g.key);
    g.rows = pivotSizes(ls as any[], qtyKey, (l: any) => String(l.order_id));
    for (const r of g.rows) {
      for (const [s, n] of Object.entries(r.sizes)) g.sizes[Number(s)] = (g.sizes[Number(s)] ?? 0) + n;
      g.total += r.total;
    }
  }

  const exportCols: Column[] = [
    { key: "code", label: "Design" },
    { key: "colour", label: "Colour" },
    { key: "category", label: "Category" },
    { key: "customer", label: "Party" },
    { key: "order_no", label: "Order no" },
    { key: "order_date", label: "Order date", type: "date" },
    ...SIZES.map((s) => ({ key: "s" + s, label: String(s), type: "int" as const })),
    { key: "total", label: "Total", type: "int" },
    ...(admin ? ([{ key: "rate", label: "Rate", type: "money" }] as Column[]) : []),
  ];
  const exportRows = groups.flatMap((g) =>
    g.rows.map((r) => ({
      code: g.code,
      colour: g.colour,
      category: g.category,
      customer: r.first.customer,
      order_no: r.first.order_no,
      order_date: r.first.order_date,
      ...Object.fromEntries(SIZES.map((s) => ["s" + s, r.sizes[s] ?? null])),
      total: r.total,
      rate: r.first.rate,
    })),
  );

  const span = 4 + SIZES.length + (admin ? 1 : 0);
  return (
    <>
      <PageHeader title="Design-wise order sheet" sub="Every design colour with the parties who ordered it — like your Excel sheet.">
        <ExportButton fileName={`design-wise-${show}`} columns={exportCols} rows={exportRows} />
        <Link href="/orders/new" className="btn-primary">
          + New order
        </Link>
      </PageHeader>
      <Tabs
        active={show}
        tabs={[
          { key: "pending", label: "Pending only", href: `/orders/by-design?show=pending&q=${encodeURIComponent(q)}` },
          { key: "all", label: "All open orders (ordered qty)", href: `/orders/by-design?show=all&q=${encodeURIComponent(q)}` },
        ]}
      />
      <form className="no-print mb-3 flex gap-2">
        <input type="hidden" name="show" value={show} />
        <input name="q" defaultValue={q} placeholder="Design no (2972 or 2972/4) or party name" className="input max-w-xs" />
        <button className="btn-secondary">Search</button>
        {q && (
          <Link href={`/orders/by-design?show=${show}`} className="btn-ghost">
            Clear
          </Link>
        )}
      </form>
      <div className="xl-wrap" style={{ maxHeight: "calc(100vh - 250px)" }}>
        <table className="xl">
          <thead>
            <tr>
              <th className="min-w-[200px] !pl-8">Party</th>
              <th>Order</th>
              <th>Date</th>
              {SIZES.map((s) => (
                <th key={s} className="!text-center" style={{ minWidth: 40 }}>
                  {s}
                </th>
              ))}
              <th className="!text-right">Total</th>
              {admin && <th className="!text-right">Rate</th>}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <Group key={g.key} g={g} admin={admin} free={freeMap.get(g.key) ?? 0} atTailor={tailorMap.get(g.key) ?? 0} span={span} />
            ))}
            {!groups.length && (
              <tr>
                <td colSpan={span} className="h-24 text-center text-muted">
                  {q ? "Nothing matches the search." : "No pending orders."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Group({ g, admin, free, atTailor, span }: { g: any; admin: boolean; free: number; atTailor: number; span: number }) {
  return (
    <>
      <tr>
        <td colSpan={span} className="!h-12 !border-b-line border-t-[6px] border-t-ground bg-white !px-4">
          <span className="flex items-center gap-2.5">
            <span className="h-5 w-1 rounded-full bg-brand-500" />
            <span className="text-[15px] font-semibold text-ink">{g.code}</span>
            {g.colour && <span className="text-sm text-muted">{g.colour}</span>}
            <span className="rounded-md bg-faint px-2 py-0.5 text-xs font-medium text-[#475467]">{g.category}</span>
            <span className="ml-auto flex gap-2 text-xs">
              <span className={`rounded-md px-2 py-0.5 ${free ? "bg-brand-50 text-brand-700" : "bg-faint text-muted"}`}>Free stock {free}</span>
              <span className={`rounded-md px-2 py-0.5 ${atTailor ? "bg-sky-50 text-sky-700" : "bg-faint text-muted"}`}>At tailor {atTailor}</span>
            </span>
          </span>
        </td>
      </tr>
      {g.rows.map((r: any) => (
        <tr key={r.first.order_id}>
          <td className="!pl-8 text-[14px] font-medium">
            <Link href={`/orders/${r.first.order_id}`} className="hover:text-brand-700 hover:underline">
              {r.first.customer}
            </Link>
          </td>
          <td className="text-muted">#{r.first.order_no}</td>
          <td className="text-muted">{fmtDate(r.first.order_date)}</td>
          {SIZES.map((s) => (
            <td key={s} className="num !text-center">
              {r.sizes[s] || ""}
            </td>
          ))}
          <td className="num font-semibold">{r.total}</td>
          {admin && <td className="num text-muted">{r.first.rate ? "₹" + Number(r.first.rate).toLocaleString("en-IN") : ""}</td>}
        </tr>
      ))}
      {g.rows.length > 1 && (
        <tr className="[&>td]:bg-[#FCFCFD]">
          <td colSpan={3} className="!pl-8 text-xs font-medium text-muted">
            Total
          </td>
          {SIZES.map((s) => (
            <td key={s} className="num !text-center font-semibold">
              {g.sizes[s] || ""}
            </td>
          ))}
          <td className="num font-semibold">{g.total}</td>
          {admin && <td />}
        </tr>
      )}
    </>
  );
}

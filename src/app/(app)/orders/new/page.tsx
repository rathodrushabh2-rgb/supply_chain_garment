import Link from "next/link";
import { OrderForm } from "@/components/OrderForm";
import { PageHeader } from "@/components/PageHeader";
import { requireUser } from "@/lib/auth";
import { nextNo, sql } from "@/lib/db";
import { today } from "@/lib/dates";
import { getCategories, getCustomers, getRates, getVariants } from "@/lib/refs";

export const metadata = { title: "New order" };

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ saved?: string; id?: string; customer?: string }> }) {
  const me = await requireUser();
  const admin = me.role === "admin";
  const sp = await searchParams;
  const [no, customers, variants, categories, rates] = await Promise.all([
    nextNo("customer_orders"),
    getCustomers(),
    getVariants(),
    getCategories(),
    admin ? getRates() : Promise.resolve({}),
  ]);
  const pre = sp.customer ? (await sql`SELECT id, name FROM customers WHERE id = ${Number(sp.customer) || 0}`)[0] : undefined;
  return (
    <>
      <PageHeader title="New customer order" sub="One row per design colour. Type quantities under each size." back={{ href: "/orders", label: "Orders" }} />
      {sp.saved && (
        <p className="mb-3 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-800">
          ✓ Order {sp.saved} saved.{" "}
          <Link href={`/orders/${sp.id}`} className="link">
            View it
          </Link>
        </p>
      )}
      {!variants.length && (
        <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          No designs yet. <Link href="/designs/new" className="link">Add a design</Link> first (or import your Excel sheet).
        </p>
      )}
      <OrderForm
        key={no}
        order={{ order_no: no, order_date: today(), customer: pre?.name ?? "" }}
        customers={customers}
        variants={variants}
        categories={categories}
        rates={rates}
        admin={admin}
      />
    </>
  );
}
